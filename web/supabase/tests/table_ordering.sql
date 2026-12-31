begin;
set local search_path = public, extensions;
select plan(46);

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

-- The café QR is public, even without a table or a customer session.
insert into cafe_private.menu_photos select org, decode('ffd8ffffd9','hex') from fixture;
select ok(has_function_privilege('anon','public.cafe_scan_menu(uuid)','EXECUTE'),'guests can open the café menu');
select ok(not has_function_privilege('anon','public.cafe_portal(uuid)','EXECUTE'),'guests cannot read loyalty balances');
select is(public.cafe_scan_menu(org)->>'photo','/9j//9k=','the café menu includes its uploaded photo') from fixture;
select is(jsonb_array_length(public.cafe_scan_menu(org)->'menu'),2,'the café menu excludes paused dishes') from fixture;
select is(public.cafe_scan_menu(gen_random_uuid()),null::jsonb,'unknown codes return no menu');
insert into public.organisations(id,name,ready) select gen_random_uuid(),'Draft Cafe',false;
select is(public.cafe_scan_menu(id),null::jsonb,'a draft café has no public menu') from public.organisations where name='Draft Cafe';

-- Owner setup.
select ok(not has_function_privilege('anon','public.cafe_order_place(text,jsonb,text,uuid)','EXECUTE'),'guests cannot place table orders');
select is(jsonb_array_length(public.cafe_menu(org)),3,'owner sees all menu items including paused items') from fixture;
select is(jsonb_array_length(public.cafe_tables(org)),1,'owner sees the configured table') from fixture;
select lives_ok(format('select public.cafe_manage_table(%L,%L,null,%L,%L,%L)',org,'add',shop,'Table 2',gen_random_uuid()),'owner adds a table') from fixture;
select is(jsonb_array_length(public.cafe_tables(org)),2,'the new table appears in the owner list') from fixture;

-- Staff access and context.
select pg_temp.sign_as(staff_id, staff_session, 'aal1') from fixture;
select throws_ok(format('select public.cafe_order_context(%L,%L)',org,other_shop),'42501','Access to this café or outlet is unavailable.','staff cannot take orders at an unassigned outlet') from fixture;
select is(public.cafe_order_context(org,shop)->'menu'->0->>'name','Filter coffee','staff sees active menu items at the assigned outlet') from fixture;
select is(jsonb_array_length(public.cafe_order_context(org,shop)->'menu'),2,'staff menu hides paused items') from fixture;

-- Linked customer table order and unlinked account refusal.
select pg_temp.sign_as(buyer, buyer_session, 'aal1') from fixture;
select is(public.cafe_order_table(token)->'table'->>'label','Table 1','linked customer loads the table menu') from fixture;
select is(jsonb_array_length(public.cafe_order_table(token)->'menu'),2,'table menu hides paused items') from fixture;
select pg_temp.sign_as(outsider, outsider_session, 'aal1') from fixture;
select throws_ok(format('select public.cafe_order_table(%L)',token),'42501','Link a verified customer account first.','an unlinked account cannot load a table menu') from fixture;
select pg_temp.sign_as(buyer, buyer_session, 'aal1') from fixture;
update fixture set order1=public.cafe_order_place(token,jsonb_build_array(jsonb_build_object('id',coffee,'quantity',2),jsonb_build_object('id',brownie,'quantity',1)), 'No sugar',gen_random_uuid());
select is(order1->>'status','received','table order starts as received') from fixture;
select is(order1->>'payment','unpaid','table order starts unpaid') from fixture;
select is(order1->>'channel','qr','table order records the QR channel') from fixture;
select is((order1->>'total')::int,40000,'table order total uses current menu prices') from fixture;
select is(jsonb_array_length(order1->'items'),2,'table order stores both item lines') from fixture;

-- Staff queue and status changes.
select pg_temp.sign_as(staff_id, staff_session, 'aal1') from fixture;
select is(jsonb_array_length(public.cafe_orders(org,shop)),1,'staff queue lists the table order') from fixture;
select throws_ok(format('select public.cafe_orders(%L,%L)',org,other_shop),'42501','Access to this café or outlet is unavailable.','staff queue is limited to assigned outlets') from fixture;
update fixture set order1=public.cafe_order_update((order1->>'id')::uuid,'start_preparing');
select is(order1->>'status','preparing','staff starts preparing the order') from fixture;
update fixture set order1=public.cafe_order_update((order1->>'id')::uuid,'mark_ready');
select is(order1->>'status','ready','staff marks the order ready') from fixture;
update fixture set order1=public.cafe_order_update((order1->>'id')::uuid,'mark_served');
select is(order1->>'status','served','staff marks the order served') from fixture;
update fixture set order1=public.cafe_order_update((order1->>'id')::uuid,'mark_paid');
select is(order1->>'payment','paid','staff marks the order paid at the counter') from fixture;
select is((order1->>'earned')::int,40,'paid order awards points at the current rate') from fixture;
select is(cafe_private.balance(org,customer)->>'pending','40','order points remain pending until tomorrow') from fixture;
select is((select count(*) from public.loyalty_sales where organisation_id=org and customer_id=customer),1::bigint,'paid order creates one loyalty sale') from fixture;
update fixture set order1=public.cafe_order_update((order1->>'id')::uuid,'mark_paid');
select is(cafe_private.balance(org,customer)->>'pending','40','paying twice does not double points') from fixture;
select throws_ok(format('select public.cafe_order_update(%L,%L,%L)',(select (order1->>'id')::uuid from fixture),'cancel','Mistake'),'P0001','Paid orders need a POS correction before cancelling.','paid orders cannot be cancelled in the kitchen queue') from fixture;

-- Staff order for a customer and unpaid cancellation.
select pg_temp.sign_as(staff_id, staff_session, 'aal1') from fixture;
update fixture set order2=public.cafe_staff_order_create(org,shop,null,customer,jsonb_build_array(jsonb_build_object('id',brownie,'quantity',1)),'Takeaway',gen_random_uuid());
select is(order2->>'channel','staff','staff creates an order for a customer') from fixture;
select is((order2->>'total')::int,10000,'staff order uses the menu price') from fixture;
update fixture set order2=public.cafe_order_update((order2->>'id')::uuid,'cancel','Customer left');
select is(order2->>'status','cancelled','an unpaid order can be cancelled') from fixture;
select is(order2->>'reason','Customer left','cancellation reason is saved') from fixture;
select is(cafe_private.balance(org,customer)->>'pending','40','a cancelled order adds no points') from fixture;

-- An email-verified account can join without a staff code.
select ok(not has_function_privilege('anon','public.cafe_join_loyalty(uuid,text,text,boolean)','EXECUTE'),'guests cannot enrol');
select pg_temp.sign_as(outsider, outsider_session, 'aal1') from fixture;
select throws_ok(format('select public.cafe_join_loyalty(%L,%L,%L,true)',org,'New member','+919000000088'),
  'P0001','CUSTOMER_JOIN_UNAVAILABLE','a phone number alone cannot claim another account') from fixture;
select throws_ok(format('select public.cafe_join_loyalty(%L,%L,%L,false)',org,'New member','+919000000089'),
  'P0001','Confirm your name and agreement to join.','enrolment requires consent') from fixture;
select is(public.cafe_join_loyalty(org,'New member','+919000000089',true),org,'verified customer joins directly') from fixture;
select is(public.cafe_portal(org)->'customer'->>'available','0','the new customer starts with zero points') from fixture;
select is(public.cafe_join_loyalty(org,'New member','+919000000089',true),org,'a retry succeeds') from fixture;
select is(count(*),1::bigint,'one consent record after retry') from cafe_private.customer_consent_events where actor=auth.uid();
select is(public.cafe_portal(org)->'customer'->>'pending','0','the other customer’s pending balance stays private') from fixture;

select * from finish();
rollback;
