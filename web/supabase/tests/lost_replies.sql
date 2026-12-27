begin;
set local search_path = public, extensions;
select plan(26);

create temporary table f as
select gen_random_uuid() org, gen_random_uuid() shop, gen_random_uuid() branch, gen_random_uuid() owner_id, gen_random_uuid() owner_session,
 gen_random_uuid() starter, gen_random_uuid() starter_session, gen_random_uuid() waiter, gen_random_uuid() waiter_session,
 gen_random_uuid() guest, gen_random_uuid() guest_session, gen_random_uuid() other, gen_random_uuid() other_session,
 gen_random_uuid() asha, gen_random_uuid() bina, gen_random_uuid() soup, gen_random_uuid() t1, repeat('d',32) token,
 repeat('1',64) opening, repeat('2',64) joining, null::text code, null::uuid made, null::jsonb o;
create function pg_temp.sign_as(actor uuid, session_id uuid, aal text) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'session_id', session_id, 'aal', aal, 'role', 'authenticated')::text, true)
$$;
insert into auth.users(id,email,email_confirmed_at)
select owner_id,'lost-owner@example.test',now() from f union all select starter,'lost-starter@example.test',now() from f union all select waiter,'lost-waiter@example.test',now() from f
union all select guest,'lost-guest@example.test',now() from f union all select other,'lost-other@example.test',now() from f;
insert into auth.sessions(id,user_id) select owner_session,owner_id from f union all select starter_session,starter from f union all select waiter_session,waiter from f
union all select guest_session,guest from f union all select other_session,other from f;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from f;
insert into public.organisations(id,name,ready) select org,'Lost replies',true from f;
insert into public.organisation_memberships(organisation_id,user_id,role) select org,owner_id,'owner' from f;
insert into public.outlets(organisation_id,id,name,numbering) select org,shop,'Counter','unique' from f union all select org,branch,'Branch','unique' from f;
insert into public.customers(organisation_id,id,registration_outlet_id,display_name) select org,asha,shop,'Asha' from f union all select org,bina,shop,'Bina' from f;
insert into public.loyalty_accounts(organisation_id,customer_id) select org,asha from f union all select org,bina from f;
insert into public.menu_items(organisation_id,id,name,category,price_paise) select org,soup,'Soup','Food',30000 from f;
insert into public.dining_tables(organisation_id,id,outlet_id,label,token) select org,t1,shop,'1',token from f;

-- A link code.
update f set code=public.cafe_issue_link(org,asha,'lost-guest@example.test','Checked in person');
select pg_temp.sign_as(other,other_session,'aal1') from f;
select throws_ok(format('select public.cafe_link_customer(%L)',code),'P0001','This invitation is unavailable for your email.','another person cannot use the code') from f;
select pg_temp.sign_as(guest,guest_session,'aal1') from f;
select is(public.cafe_link_customer(code),org,'the code links its person') from f;
select is(public.cafe_link_customer(code),org,'sending it again gives the same answer') from f;
select is((select count(*)::int from public.cafe_audit_events e,f where e.organisation_id=f.org and e.action='portal_linked'),1,'the link is recorded once');
select pg_temp.sign_as(other,other_session,'aal1') from f;
select throws_ok(format('select public.cafe_link_customer(%L)',code),'P0001','This invitation is unavailable for your email.','a used code is still no use to anyone else') from f;
delete from cafe_private.customer_portal_links l using f where l.organisation_id=f.org;
select pg_temp.sign_as(guest,guest_session,'aal1') from f;
select throws_ok(format('select public.cafe_link_customer(%L)',code),'P0001','This invitation is unavailable for your email.','a used code cannot bring back a link that was removed') from f;
insert into cafe_private.customer_portal_links(organisation_id,customer_id,user_id) select org,asha,guest from f;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from f;
update f set code=cafe_private.new_link(org,asha,'lost-guest@example.test');
select pg_temp.sign_as(guest,guest_session,'aal1') from f;
select is(public.cafe_link_customer(code),org,'a fresh code for a link that stands is no clash') from f;
update cafe_private.customer_portal_invites i set expires_at=now() from f where i.organisation_id=f.org;
select throws_ok(format('select public.cafe_link_customer(%L)',code),'P0001','This invitation is unavailable for your email.','an expired code is refused even after it worked') from f;

-- An opening code.
insert into cafe_private.owner_invites(id,email,token_hash,expires_at) select gen_random_uuid(),'lost-starter@example.test',sha256(convert_to(opening,'UTF8')),now()+interval '1 day' from f;
select pg_temp.sign_as(starter,starter_session,'aal2') from f;
update f set made=public.cafe_open_workspace(opening,'Fresh start','Counter','unique',10);
select is(public.cafe_open_workspace(opening,'Fresh start','Counter','unique',10),made,'opening again gives the same restaurant') from f;
select is((select count(*)::int from public.organisation_memberships m,f where m.user_id=f.starter),1,'only one restaurant was opened');
select pg_temp.sign_as(starter,starter_session,'aal1') from f;
select throws_ok(format('select public.cafe_open_workspace(%L,%L,%L,%L,10)',opening,'Fresh start','Counter','unique'),'42501','MFA_REQUIRED','a repeat still needs the second step') from f;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from f;
select throws_ok(format('select public.cafe_open_workspace(%L,%L,%L,%L,10)',opening,'Fresh start','Counter','unique'),'P0001','Invitation unavailable for this account.','the opening code is no use to another owner') from f;
select throws_ok(format('select public.cafe_open_workspace(%L,%L,%L,%L,10)',repeat('9',64),'Fresh start','Counter','unique'),'P0001','Invitation unavailable for this account.','an unknown code is refused') from f;

-- Joining at a closed outlet.
insert into cafe_private.staff_invites(id,organisation_id,outlet_id,email,token_hash,expires_at) select gen_random_uuid(),org,branch,'lost-waiter@example.test',sha256(convert_to(joining,'UTF8')),now()+interval '1 day' from f;
update public.outlets o set active=false from f where o.id=f.branch;
select pg_temp.sign_as(waiter,waiter_session,'aal1') from f;
select throws_ok(format('select public.cafe_accept_invite(%L)',joining),'P0001','This outlet is closed right now. Ask the owner to open it or send you a new invitation.','joining a closed outlet says who can fix it') from f;
select is((select count(*)::int from public.organisation_memberships m,f where m.user_id=f.waiter),0,'nobody is left half joined');
update public.outlets o set active=true from f where o.id=f.branch;
select is(public.cafe_accept_invite(joining),org,'the same invitation works once the outlet is open') from f;
select is(public.cafe_accept_invite(joining),org,'and again after a lost reply') from f;

-- A table that stops taking orders.
select pg_temp.sign_as(guest,guest_session,'aal1') from f;
update f set o=public.cafe_order_place(token,jsonb_build_array(jsonb_build_object('id',soup,'quantity',1)),null,gen_random_uuid());
select is(public.cafe_order_table(token)->'taking','true'::jsonb,'an open table takes orders') from f;
update public.dining_tables t set active=false from f where t.id=f.t1;
select is(array[x->'taking',x->'menu',to_jsonb(jsonb_array_length(x->'orders'))],array['false','[]','1']::jsonb[],'a guest still sees an open order at a paused table') from (select public.cafe_order_table(token) x from f) q;
select throws_ok(format('select public.cafe_order_place(%L,%L,null,gen_random_uuid())',token,jsonb_build_array(jsonb_build_object('id',soup,'quantity',1))),'P0001','This table QR is unavailable.','a paused table takes no new order') from f;
select pg_temp.sign_as(other,other_session,'aal1') from f;
select throws_ok(format('select public.cafe_order_table(%L)',token),'P0001','This table QR is unavailable.','nobody else learns anything about a paused table') from f;

-- A bill for someone who has left.
update public.customers x set active=false from f where x.id=f.asha;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from f;
update f set o=public.cafe_order_update((o->>'id')::uuid,'mark_paid');
select is(array[o->>'payment',o->>'points',o->>'earned'],array['paid','none','0'],'the bill is settled without points') from f;
select is((select count(*)::int from public.loyalty_sales s,f where s.organisation_id=f.org),0,'a closed account earns nothing');
select is(public.cafe_order_update((o->>'id')::uuid,'mark_paid')->>'payment','paid','marking it paid again changes nothing') from f;
update public.customers x set active=true from f where x.id=f.asha;
select is((select count(*)::int from public.loyalty_receipts r,f where r.organisation_id=f.org),0,'no receipt is used up');
select pg_temp.sign_as(guest,guest_session,'aal1') from f;
select throws_ok(format('select public.cafe_order_table(%L)','zz'),'P0001','This table QR is unavailable.','a malformed code is refused');
select * from finish();
rollback;
