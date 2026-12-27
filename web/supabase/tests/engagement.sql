begin;
set local search_path = public, extensions;
select no_plan();

create temporary table fixture as
select gen_random_uuid() as org, gen_random_uuid() as shop, gen_random_uuid() as other_shop,
       gen_random_uuid() as owner_id, gen_random_uuid() as owner_session,
       gen_random_uuid() as staff_id, gen_random_uuid() as staff_session,
       gen_random_uuid() as buyer, gen_random_uuid() as buyer_session,
       gen_random_uuid() as outsider, gen_random_uuid() as outsider_session,
       gen_random_uuid() as customer, gen_random_uuid() as coffee, gen_random_uuid() as brownie,
       gen_random_uuid() as tea, gen_random_uuid() as table1,
       '0123456789abcdef0123456789abcdef'::text as token,
       null::jsonb as order1, null::jsonb as order2;

insert into auth.users(id,email,email_confirmed_at)
select owner_id,'order-owner@example.test',now() from fixture
union all select staff_id,'order-staff@example.test',now() from fixture
union all select buyer,'order-buyer@example.test',now() from fixture
union all select outsider,'order-outsider@example.test',now() from fixture;

insert into auth.sessions(id,user_id)
select owner_session,owner_id from fixture
union all select staff_session,staff_id from fixture
union all select buyer_session,buyer from fixture
union all select outsider_session,outsider from fixture;

create function pg_temp.sign_as(actor uuid, session_id uuid, aal text) returns void
language plpgsql as $$
begin
 perform set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'session_id', session_id, 'aal', aal, 'role', 'authenticated')::text, true);
end $$;

select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
insert into public.organisations(id,name,ready) select org,'Order Test',true from fixture;
insert into public.organisation_memberships(organisation_id,user_id,role)
select org,owner_id,'owner' from fixture union all select org,staff_id,'staff' from fixture;
insert into public.outlets(organisation_id,id,name)
select org,shop,'Counter' from fixture union all select org,other_shop,'Other counter' from fixture;
insert into public.outlet_assignments(organisation_id,outlet_id,user_id) select org,shop,staff_id from fixture;
insert into public.customers(organisation_id,id,registration_outlet_id,display_name) select org,customer,shop,'Order Buyer' from fixture;
insert into public.loyalty_accounts(organisation_id,customer_id) select org,customer from fixture;
insert into cafe_private.customer_contacts(organisation_id,customer_id,phone) select org,customer,'+919000000088' from fixture;
insert into cafe_private.customer_portal_links(organisation_id,customer_id,user_id) select org,customer,buyer from fixture;
insert into public.menu_items(organisation_id,id,name,description,category,price_paise,active)
select org,coffee,'Filter coffee','Fresh coffee','Drinks',15000,true from fixture
union all select org,brownie,'Brownie','Warm brownie','Food',10000,true from fixture
union all select org,tea,'Masala chai','Paused item','Drinks',6000,false from fixture;
insert into public.dining_tables(organisation_id,id,outlet_id,label,token) select org,table1,shop,'Table 1',token from fixture;

select ok(not has_function_privilege('anon','public.cafe_club(uuid,text,jsonb)','EXECUTE'),'no guest profiles');
select is(cafe_marketing(org,'brand','{"title":"My club","colour":"#224466","logo":"","review":"https://g.page/r/test/review","reward":"Cookie"}')->'brand'->>'title','My club','save brand') from fixture;
select is(cafe_marketing(org,'channels','{"sms_header":"COFFEE","wa_header":"Corner"}')->'brand'->>'sms_header','COFFEE','save headers') from fixture;
select pg_temp.sign_as(staff_id,staff_session,'aal1') from fixture;
select throws_ok(format('select cafe_marketing(%L)',org),'42501','Access to this café or outlet is unavailable.','staff denied') from fixture;
select pg_temp.sign_as(buyer,buyer_session,'aal1') from fixture;
select is(cafe_club(org)->>'sms','false','permission off by default') from fixture;
select is(cafe_club(org,'preferences','{"sms":true,"whatsapp":false,"birthday":"02-29"}')->>'birthday','02-29','month and day only') from fixture;
select cafe_club(org,'feedback','{"stars":4,"note":"Fast service"}') from fixture;
select cafe_club(org,'feedback','{"stars":5,"note":"Wonderful"}') from fixture;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from fixture;
select is(jsonb_array_length(cafe_marketing(org)->'ratings'),1,'one rating per day') from fixture;
select is(cafe_marketing(org)->'segments'->'all'->>'sms','1','group counts') from fixture;
select cafe_marketing(org,'create',jsonb_build_object('id',gen_random_uuid(),'title','Offer','channel',ch,'audience','all','recurring',false,'body','Welcome','gift','Tea','template','tea','rate',10)) from fixture cross join unnest(array['portal','sms','whatsapp']) ch;
select cafe_private.run_campaigns(org) from fixture;
select cafe_private.run_campaigns(org) from fixture;
select is(count(*)::int,2,'two eligible channels and no duplicate messages') from cafe_private.deliveries;
select is(count(*)::int,1,'external delivery is preview only') from cafe_private.deliveries where status='preview';
select is(cafe_marketing(org,'redeem',jsonb_build_object('code',code))->>'redeemed','Tea','one use voucher') from cafe_private.deliveries where status='portal';
select throws_ok(format('select cafe_marketing(%L,''redeem'',%L)',org,jsonb_build_object('code',code)),'P0001','Check the voucher. It may already be used or cancelled.','replay refused') from cafe_private.deliveries where status='portal';
select pg_temp.sign_as(buyer,buyer_session,'aal1') from fixture;
update fixture set order1=cafe_order_place(token,jsonb_build_array(jsonb_build_object('id',coffee,'quantity',1)),'',gen_random_uuid());
select pg_temp.sign_as(staff_id,staff_session,'aal1') from fixture;
update fixture set order1=cafe_order_update((order1->>'id')::uuid,'mark_paid');
insert into public.customers(organisation_id,id,registration_outlet_id,display_name) select org,outsider,shop,'Friend' from fixture;
insert into public.loyalty_accounts select org,outsider from fixture;
insert into cafe_private.customer_contacts select org,outsider,'+919000000089' from fixture;
insert into cafe_private.customer_portal_links(organisation_id,customer_id,user_id) select org,outsider,outsider from fixture;
select pg_temp.sign_as(outsider,outsider_session,'aal1') from fixture;
select is(cafe_club(f.org,'refer',jsonb_build_object('invite',m.invite))->>'joined','true','new friend accepts') from fixture f join cafe_private.members m on m.person=f.customer;
update fixture set order2=cafe_order_place(token,jsonb_build_array(jsonb_build_object('id',coffee,'quantity',1)),'',gen_random_uuid());
select pg_temp.sign_as(staff_id,staff_session,'aal1') from fixture;
update fixture set order2=cafe_order_update((order2->>'id')::uuid,'mark_paid');
select is(count(*)::int,2,'two referral vouchers') from cafe_private.deliveries where source is not null;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from fixture;
select cafe_reverse_loyalty_sale(f.org,t.id,'Test refund',gen_random_uuid()) from fixture f join loyalty_sales t on t.customer_id=f.outsider;
select is(count(*)::int,2,'reversal voids vouchers') from cafe_private.deliveries where status='cancelled';
-- Test the scheduled worker without contacting providers.
update cafe_private.members set birthday=to_date('2000-'||to_char(cafe_private.today(),'MM-DD'),'YYYY-MM-DD') where sms;
insert into cafe_private.campaigns(org,title,channel,audience,recurring,starts,body,gift,template,header,rate)
select org,s,'sms',s,true,now()-interval '1 day','Test','','demo','COFFEE',25
from fixture cross join unnest(array['welcome','first','repeat','birthday','anniversary','inactive']) s;
insert into cafe_private.campaigns(org,title,channel,audience,recurring,starts,body,gift,template,header,rate)
select org,'Tomorrow','sms','all',false,now()+interval '1 day','Test','','demo','COFFEE',25 from fixture;
select cafe_private.run_campaigns(org,true) from fixture;
select cafe_private.run_campaigns(org,true) from fixture;
select is((select array_agg(q.title order by q.title) from cafe_private.deliveries d join cafe_private.campaigns q on q.id=d.campaign where d.status='queued'),array['birthday','first','welcome'],'only matching automations are queued once');
select is((cafe_marketing(org)->'segments'->'first'->>'total')::int,1,'refunds excluded from paid visit counts') from fixture;
select is((select count(*)::int from cafe_private.campaigns where title='Tomorrow' and completed is null),1,'future campaign waits');
select pg_temp.sign_as(buyer,buyer_session,'aal1') from fixture;
select cafe_club(org,'preferences','{"sms":false,"whatsapp":false}') from fixture;
select is(count(*)::int,0,'opt-out cancels queued deliveries') from cafe_private.deliveries where status='queued';
select pg_temp.sign_as(owner_id,owner_session,'aal2') from fixture;
-- An entirely unused pair may be replaced once. Any use blocks a second pair.
select is(cafe_marketing(org)->'referralReviews','[]'::jsonb,'no review for an unused pair') from fixture;
select pg_temp.sign_as(outsider,outsider_session,'aal1') from fixture;
update fixture set order2=cafe_order_place(token,jsonb_build_array(jsonb_build_object('id',coffee,'quantity',1)),'',gen_random_uuid());
select pg_temp.sign_as(staff_id,staff_session,'aal1') from fixture;
update fixture set order2=cafe_order_update((order2->>'id')::uuid,'mark_paid');
select pg_temp.sign_as(owner_id,owner_session,'aal2') from fixture;
select is(cafe_marketing(org)->>'earned','1','replacement qualifies once') from fixture;
select is(count(*)::int,2,'one replacement pair') from cafe_private.deliveries where source is not null and status='portal';
create temporary table supplied as
select d.* from fixture f join cafe_private.deliveries d on d.person=f.customer where d.source is not null and d.status='portal';
select is(cafe_marketing(org,'redeem',jsonb_build_object('code',code))->>'redeemed','Cookie','sponsor uses voucher') from supplied;
update supplied s set used=d.used from cafe_private.deliveries d where s.id=d.id;
select cafe_reverse_loyalty_sale(org,source,'Returned order',gen_random_uuid()) from supplied;
select is(cafe_marketing(org)->>'earned','0','reversed sale excluded despite use') from fixture;
select is(cafe_marketing(s.org)->'referralReviews',jsonb_build_array(jsonb_build_object(
 'code',s.code,'gift',s.gift,'used',s.used,'reversed',r.recorded_at,'reason','Returned order')),
 'manual review matches the original voucher and reversal') from supplied s join loyalty_reversals r on r.sale_id=s.source;
select is(d.used,s.used,'redemption history preserved') from supplied s join cafe_private.deliveries d using(id);
select is(count(*)::int,1,'unused counterpart cancelled') from supplied s join cafe_private.deliveries d using(source) where d.status='cancelled';
select throws_ok(format('select cafe_marketing(%L,''redeem'',%L)',org,jsonb_build_object('code',code)),'P0001','Check the voucher. It may already be used or cancelled.','used voucher stays blocked') from supplied;
select pg_temp.sign_as(outsider,outsider_session,'aal1') from fixture;
update fixture set order2=cafe_order_place(token,jsonb_build_array(jsonb_build_object('id',coffee,'quantity',1)),'',gen_random_uuid());
select pg_temp.sign_as(staff_id,staff_session,'aal1') from fixture;
update fixture set order2=cafe_order_update((order2->>'id')::uuid,'mark_paid');
select is(count(*)::int,4,'later purchase cannot issue another pair') from cafe_private.deliveries where source is not null;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from fixture;
select is(jsonb_array_length(cafe_marketing(org)->'referralReviews'),1,'one review after repurchase') from fixture;
select pg_temp.sign_as(buyer,buyer_session,'aal1') from fixture;
select cafe_privacy(org,'withdraw') from fixture;
select is(count(*)::int,0,'withdrawal removes preferences') from cafe_private.members m join fixture f on m.person=f.customer;
select * from finish();
rollback;
