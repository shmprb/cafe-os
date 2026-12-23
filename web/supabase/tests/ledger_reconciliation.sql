-- Isolated fictional data. Test the public procedures and the resulting private
-- balances together, including an approved reward whose checkout is still open.
begin;
set local search_path = public, extensions;
select plan(46);
select is(cafe_private.earned(12999,10),12,'fractional rupees are floored once');
select is(cafe_private.earned(10000,0),0,'an explicit zero rate earns nothing');
select is(cafe_private.earned(100000000,30),300000,'maximum subtotal and rate are exact');
select is(cafe_private.today(),(statement_timestamp() at time zone 'Asia/Kolkata')::date,
  'unlock day uses the India calendar');

-- A single test session switches role claims without contacting an Auth service.
create temporary table fixture as
select gen_random_uuid() as org, gen_random_uuid() as first_shop, gen_random_uuid() as second_shop,
       gen_random_uuid() as owner_id, gen_random_uuid() as owner_session,
       gen_random_uuid() as buyer, gen_random_uuid() as buyer_session,
       gen_random_uuid() as customer, gen_random_uuid() as other_customer,
       gen_random_uuid() as reward, gen_random_uuid() as version, gen_random_uuid() as first_receipt,
       gen_random_uuid() as original, gen_random_uuid() as checkout_req,
       null::uuid as claim, null::uuid as completed, null::uuid as replacement;
insert into auth.users(id,email,email_confirmed_at)
select owner_id,'ledger-owner@example.test',now() from fixture
union all select buyer,'ledger-buyer@example.test',now() from fixture;
insert into auth.sessions(id,user_id)
select owner_session,owner_id from fixture union all select buyer_session,buyer from fixture;
create function pg_temp.sign_as(actor uuid, session_id uuid, aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',jsonb_build_object(
    'sub',actor,'session_id',session_id,'aal',aal,'role','authenticated')::text,true);
end $$;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from fixture;
insert into public.organisations(id,name,ready) select org,'Ledger Test',true from fixture;
insert into public.organisation_memberships(organisation_id,user_id,role) select org,owner_id,'owner' from fixture;
insert into public.outlets(organisation_id,id,name)
select org,first_shop,'Market' from fixture union all select org,second_shop,'Station' from fixture;
insert into public.customers(organisation_id,id,registration_outlet_id,display_name)
select org,customer,first_shop,'Test A' from fixture union all select org,other_customer,first_shop,'Test B' from fixture;
insert into public.loyalty_accounts(organisation_id,customer_id)
select org,customer from fixture union all select org,other_customer from fixture;
insert into cafe_private.customer_contacts(organisation_id,customer_id,phone)
select org,customer,'+919000000011' from fixture union all select org,other_customer,'+919000000012' from fixture;
insert into cafe_private.customer_portal_links(organisation_id,customer_id,user_id)
select org,customer,buyer from fixture;
insert into public.loyalty_rewards(organisation_id,id) select org,reward from fixture;
insert into public.loyalty_reward_versions(organisation_id,id,reward_id,item,size,cost,minimum)
select org,version,reward,'Cookie','One',25,10000 from fixture;
update public.loyalty_rewards set current_version=version from fixture where id=reward;

-- Seed yesterday's sale explicitly. Its earned points are available today.
insert into public.loyalty_receipts(organisation_id,outlet_id,id,number)
select org,first_shop,first_receipt,'TEST-1' from fixture;
insert into public.loyalty_sales(organisation_id,outlet_id,id,customer_id,receipt_id,receipt,
  request_id,eligible_paise,points_per_hundred,earned_points,redeemed_points,actor_id,rule_id,recorded_at)
select org,first_shop,original,customer,first_receipt,'TEST-1',gen_random_uuid(),25000,10,25,0,
  owner_id,g.rule_id,now()-interval '1 day' from fixture join public.organisations g on g.id=org;
insert into public.loyalty_ledger(organisation_id,sale_id,customer_id,event,delta,actor_id,recorded_at,available_on)
select org,original,customer,'earned',25,owner_id,now()-interval '1 day',cafe_private.today() from fixture;
insert into public.cafe_audit_events(organisation_id,outlet_id,actor_id,action,subject_id,request_id)
select org,first_shop,owner_id,'loyalty_sale_recorded',original,s.request_id
from fixture join public.loyalty_sales s on s.id=original;

select is(public.cafe_find_loyalty_customer(org,second_shop,'+919000000011')->>'available','25',
  'an exact lookup at the second shop sees mature points from the first') from fixture;
select throws_ok(format('select public.cafe_request_reward(%L,%L,%L,%L,9999,gen_random_uuid(),%L)',
  org,second_shop,customer,version,g.rule_id),'P0001','MINIMUM_SPEND_NOT_MET','minimum applies to current subtotal')
  from fixture join public.organisations g on g.id=org;
update fixture set claim=(public.cafe_request_reward(org,second_shop,customer,version,10000,gen_random_uuid(),g.rule_id)->>'id')::uuid
from public.organisations g where g.id=org;
select is(public.cafe_checkout_claim(org,second_shop,q.request_id)->>'id',claim::text,'creator can resume a pending approval') from fixture join cafe_private.reward_requests q on q.id=claim;
select is(public.cafe_checkout_claim(org,first_shop,q.request_id),null::jsonb,'an unrelated outlet cannot resume this approval') from fixture join cafe_private.reward_requests q on q.id=claim;
select ok(not has_function_privilege('anon','public.cafe_checkout_claim(uuid,uuid,uuid)','EXECUTE'),'guests cannot resume a request');
select is(cafe_private.balance(org,customer)->>'reserved','0','a request alone reserves nothing') from fixture;
select throws_ok(format('select public.cafe_record_loyalty_sale(%L,%L,%L,%L,%L,10000,%L,%L)',
  org,second_shop,customer,checkout_req,'TEST-2',g.rule_id,claim),'P0001','APPROVAL_REQUIRED',
  'unapproved checkout fails') from fixture join public.organisations g on g.id=org;
select is((select count(*) from public.loyalty_receipts where organisation_id=org),1::bigint,
  'failed checkout rolls back the receipt') from fixture;
select pg_temp.sign_as(buyer,buyer_session,'aal1') from fixture;
select is(public.cafe_claim(claim,'approve')->>'status','approved','linked customer approves') from fixture;
select is(cafe_private.balance(org,customer),'{"available":0,"pending":0,"reserved":25}'::jsonb,
  'approval holds the exact available balance') from fixture;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from fixture;
select throws_ok(format('select public.cafe_reverse_loyalty_sale(%L,%L,%L,gen_random_uuid())',
  org,original,'Testing held balance'),'P0001','These points have been used or reserved. No changes were made.',
  'the owner cannot reverse points held for an approved reward') from fixture;
update fixture set completed=(public.cafe_record_loyalty_sale(org,second_shop,customer,checkout_req,
  'TEST-2',10000,g.rule_id,claim)->>'id')::uuid from public.organisations g where g.id=org;
select is(cafe_private.balance(org,customer),'{"available":0,"pending":10,"reserved":0}'::jsonb,
  'checkout spends held points and earns on the paid subtotal') from fixture;
select is((select available_on from public.loyalty_ledger where sale_id=completed and event='earned'),
  cafe_private.today()+1,'earnings unlock tomorrow') from fixture;
select is(public.cafe_record_loyalty_sale(org,second_shop,customer,checkout_req,'TEST-2',10000,g.rule_id,claim)->>'id',
  completed::text,'retry returns the same saved sale') from fixture join public.organisations g on g.id=org;
select is((select count(*) from public.loyalty_ledger where sale_id=completed),2::bigint,
  'retry keeps one earn and one spend') from fixture;
select is((select count(*) from public.cafe_audit_events where subject_id=completed and action='loyalty_sale_recorded'),
  1::bigint,'retry keeps one checkout audit') from fixture;
select throws_ok(format('select public.cafe_record_loyalty_sale(%L,%L,%L,%L,%L,12000,%L,%L)',
  org,second_shop,customer,checkout_req,'TEST-2',g.rule_id,claim),'P0001','REQUEST_CONFLICT',
  'changed subtotal under the same key conflicts') from fixture join public.organisations g on g.id=org;
do $$
declare f fixture;
begin
  select * into strict f from fixture;
  perform public.cafe_reverse_loyalty_sale(f.org,f.completed,'Checkout cancelled',gen_random_uuid());
end $$;
select is(cafe_private.balance(org,customer),'{"available":25,"pending":0,"reserved":0}'::jsonb,
  'full reversal cancels pending earnings and immediately returns the spend') from fixture;
select is((select sum(delta) from public.loyalty_ledger where sale_id=completed),0::bigint,
  'original and compensating postings net to zero') from fixture;
select is((select count(*) from public.cafe_audit_events where subject_id=completed and action='loyalty_sale_reversed'),
  1::bigint,'reversal has one audit event') from fixture;
select is(public.cafe_find_loyalty_customer(org,first_shop,'+919000000012')->>'available','0',
  'the replacement customer begins with zero points') from fixture;
update fixture set replacement=(public.cafe_correct(org,original,'Wrong customer',gen_random_uuid(),other_customer)->>'id')::uuid;
select is((select receipt_id from public.loyalty_sales where id=replacement),first_receipt,
  'correction preserves the receipt') from fixture;
select is(cafe_private.balance(org,other_customer),'{"available":25,"pending":0,"reserved":0}'::jsonb,
  'correction preserves the original unlock date') from fixture;
select is(cafe_private.balance(org,customer),'{"available":0,"pending":0,"reserved":0}'::jsonb,
  'the original customer no longer has the corrected points') from fixture;
select throws_ok(format('select public.cafe_reverse_loyalty_sale(%L,%L,%L,gen_random_uuid())',
  org,completed,'Cannot reverse twice'),'P0001','This entry was already reversed.',
  'a second reversal with a fresh request ID is rejected') from fixture;
select throws_ok(format('select public.cafe_record_loyalty_sale(%L,%L,%L,gen_random_uuid(),%L,10000,%L)',
  org,first_shop,other_customer,'test-1',g.rule_id),'P0001','DUPLICATE_RECEIPT',
  'a corrected receipt remains reserved even with changed case') from fixture join public.organisations g on g.id=org;
select is(jsonb_array_length(public.cafe_history(org)),3,
  'owner history retains the two original entries and replacement') from fixture;
select pg_temp.sign_as(owner_id,owner_session,'aal1') from fixture;
select throws_ok(format('select public.cafe_history(%L)',org),'42501','MFA_REQUIRED',
  'direct history access checks the owner second factor') from fixture;
select throws_ok(format('select public.cafe_issue_link(%L,%L,%L,%L)',
  org,other_customer,'ledger-buyer@example.test','Receipt checked'),'42501','MFA_REQUIRED',
  'portal recovery requires owner MFA') from fixture;
select pg_temp.sign_as(buyer,buyer_session,'aal1') from fixture;
select is(jsonb_array_length(public.cafe_my_history(org)),2,
  'the original customer cannot see a replacement booked to another person') from fixture;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from fixture;
create temporary table link_test as
select public.cafe_issue_link(org,customer,'ledger-buyer@example.test','Receipt checked in person') as code from fixture;
select is((select count(*) from cafe_private.customer_portal_links where organisation_id=org),0::bigint,
  'recovery immediately removes the old portal link') from fixture;
select throws_ok(format('select public.cafe_link_customer(%L)',code),'P0001',
  'This invitation is unavailable for your email.','wrong verified email cannot claim the link') from link_test;
select pg_temp.sign_as(buyer,buyer_session,'aal1') from fixture;
select is(public.cafe_link_customer(code),org,'the original verified customer may link again') from link_test,fixture;
select throws_ok(format('select public.cafe_link_customer(%L)',code),'P0001',
  'This invitation is unavailable for your email.','link codes are single use') from link_test;
select is(public.cafe_portal(org)->'customer'->>'available','0',
  'recovery keeps the same balance') from fixture;
create temporary table erasure as select public.cafe_privacy(org,'erasure') as case_id from fixture;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from fixture;
select is(jsonb_array_length(public.cafe_export(org,customer)->'transactions'),2,
  'a customer export excludes the replacement customer transaction') from fixture;
do $$
begin
  perform public.cafe_close_case(org,case_id,'Identity checked in person') from fixture,erasure;
end $$;
select is((select display_name from public.customers where id=customer),'Former customer',
  'closing erasure removes the display name') from fixture;
select is((select count(*) from cafe_private.customer_contacts where customer_id=customer),0::bigint,
  'erasure removes the original mobile') from fixture;
select is((select count(*) from cafe_private.customer_portal_links where customer_id=customer),0::bigint,
  'erasure removes the portal link') from fixture;
select is((select count(*) from public.loyalty_ledger where customer_id=customer),6::bigint,
  'erasure retains postings for reconciliation') from fixture;
select is(cafe_private.balance(org,other_customer)->>'available','25',
  'erasure does not change the replacement customer balance') from fixture;
select pg_temp.sign_as(buyer,buyer_session,'aal1') from fixture;
select throws_ok(format('select public.cafe_portal(%L)',org),'42501','Link a verified customer account first.',
  'the former link cannot read a customer after erasure') from fixture;
select * from finish();
rollback;
