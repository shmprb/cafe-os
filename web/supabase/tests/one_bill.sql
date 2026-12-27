begin;
set local search_path = public, extensions;
select plan(55);

create temporary table f as
select gen_random_uuid() org, gen_random_uuid() shop, gen_random_uuid() branch, gen_random_uuid() owner_id, gen_random_uuid() owner_session,
 gen_random_uuid() waiter, gen_random_uuid() waiter_session, gen_random_uuid() asha, gen_random_uuid() bina, gen_random_uuid() soup,
 gen_random_uuid() req, null::jsonb a, null::jsonb b, null::jsonb d, null::jsonb s;
create function pg_temp.sign_as(actor uuid, session_id uuid, aal text) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'session_id', session_id, 'aal', aal, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.owner() returns void language sql as $$ select pg_temp.sign_as(owner_id,owner_session,'aal2') from f $$;
create function pg_temp.waiter() returns void language sql as $$ select pg_temp.sign_as(waiter,waiter_session,'aal1') from f $$;
create function pg_temp.ids(variadic o jsonb[]) returns uuid[] language sql as $$ select array(select (x->>'id')::uuid from unnest(o) x) $$;
create function pg_temp.ask(who uuid,plates int default 1,outlet uuid default null) returns jsonb language sql as $$
 select public.cafe_staff_order_create(org,coalesce(outlet,shop),null,who,jsonb_build_array(jsonb_build_object('id',soup,'quantity',plates)),null,gen_random_uuid()) from f
$$;
create function pg_temp.till(who uuid,printed text,on_it uuid[] default null,not_on_it uuid[] default null,paise bigint default 20000,r uuid default gen_random_uuid(),outlet uuid default null) returns jsonb language sql as $$
 select public.cafe_record_loyalty_sale(org,coalesce(outlet,shop),who,r,printed,paise,(select rule_id from public.organisations where id=org),null,null,null,on_it,not_on_it) from f
$$;
create function pg_temp.pay(o jsonb,with_bill uuid default null,other uuid[] default null) returns jsonb language sql as $$ select public.cafe_order_update((o->>'id')::uuid,'mark_paid',null,with_bill,other) $$;
-- Everything here happens at one moment, so bills of an earlier part look recent. This says that none of them is the order.
create function pg_temp.pay_alone(o jsonb) returns jsonb language sql as $$
 select pg_temp.pay(o,null,array(select b.id from public.orders x,cafe_private.order_bills(x) b where x.id=(o->>'id')::uuid))
$$;
create function pg_temp.now(o jsonb) returns jsonb language sql as $$ select cafe_private.order_json(x) from public.orders x where x.id=(o->>'id')::uuid $$;
create function pg_temp.why(statement text) returns text language plpgsql as $$ begin execute statement; return 'saved'; exception when raise_exception then return sqlerrm; end $$;
-- What this customer has earned, over all sales that stand.
create function pg_temp.points(who uuid) returns int language sql as $$ select (cafe_private.balance(org,who)->>'pending')::int from f $$;
-- Closes what is open and forgets the day, so that each part starts afresh.
create function pg_temp.fresh() returns void language sql as $$
 update public.orders set status='cancelled' where organisation_id=(select org from f) and payment_status='unpaid';
 update public.orders set paid_at=paid_at-interval '3 days',created_at=created_at-interval '3 days' where organisation_id=(select org from f);
$$;

insert into auth.users(id,email,email_confirmed_at) select owner_id,'bill-owner@example.test',now() from f union all select waiter,'bill-waiter@example.test',now() from f;
insert into auth.sessions(id,user_id) select owner_session,owner_id from f union all select waiter_session,waiter from f;
select pg_temp.owner();
insert into public.organisations(id,name,ready,points_per_hundred) select org,'One bill',true,10 from f;
insert into public.organisation_memberships(organisation_id,user_id,role) select org,owner_id,'owner' from f union all select org,waiter,'staff' from f;
insert into public.outlets(organisation_id,id,name,numbering) select org,shop,'Counter','unique' from f union all select org,branch,'Branch','unique' from f;
insert into public.outlet_assignments(organisation_id,outlet_id,user_id) select org,shop,waiter from f union all select org,branch,waiter from f;
insert into public.customers(organisation_id,id,registration_outlet_id,display_name) select org,asha,shop,'Asha' from f union all select org,bina,shop,'Bina' from f;
insert into cafe_private.customer_contacts select org,asha,'+919800000001' from f union all select org,bina,'+919800000002' from f;
insert into public.loyalty_accounts(organisation_id,customer_id) select org,asha from f union all select org,bina from f;
insert into public.menu_items(organisation_id,id,name,category,price_paise) select org,soup,'Soup','Food',30000 from f;
insert into cafe_private.selections select org,g,w,u,now()+interval '20 minutes' from f,unnest(array[asha,bina]) w,unnest(array[shop,branch]) g,unnest(array[owner_id,waiter]) u;

-- The order is open, and its bill is entered in Checkout.
select pg_temp.waiter();
update f set a=pg_temp.ask(asha);
select is(pg_temp.why(format('select pg_temp.till(%L,%L)',asha,'T-1')),'CHECK_ORDERS','a bill is not saved while an order may be on it') from f;
select is((select count(*)::int from public.loyalty_receipts r,f where r.organisation_id=f.org),0,'and its number stays free');
select is(v->0->>'number',a->>'number','Checkout can show which order') from f,public.cafe_bill_orders(org,shop,asha) v;
select is(v->0->>'counted','false','which is not counted yet') from f,public.cafe_bill_orders(org,shop,asha) v;
update f set s=pg_temp.till(asha,'T-1',pg_temp.ids(a),null,20000,req);
select is(s->>'earned','20','the bill earns on what was entered') from f;
select is(pg_temp.now(a)->>'payment','paid','the order is paid by it') from f;
select is(pg_temp.now(a)->>'bill','T-1','and names the bill') from f;
select is(pg_temp.now(a)->>'earned','20','with the points of the bill') from f;
select is(pg_temp.points(asha),20,'the points are there once') from f;
select is(pg_temp.pay(a)->>'bill','T-1','marking it paid again changes nothing') from f;
select is(pg_temp.points(asha),20,'and adds nothing') from f;
select is(pg_temp.till(asha,'T-1',pg_temp.ids(a),null,20000,req)->>'id',s->>'id','a repeat after a lost reply gives the same sale') from f;
select is(pg_temp.why(format('select pg_temp.till(%L,%L,null,null,20000,%L)',asha,'T-1',req)),'REQUEST_CONFLICT','the same request cannot say something else about the order') from f;
select is((select e.details->>'bill' from public.cafe_audit_events e,f where e.organisation_id=f.org and e.action='order_paid'),'T-1','the activity list names the bill');
select is(pg_temp.why(format('select pg_temp.till(%L,%L)',asha,'T-2')),'saved','the next bill is not asked about an order whose bill is known') from f;

-- Several orders on one bill, and one that is not.
select pg_temp.fresh();
update f set a=pg_temp.ask(bina),b=pg_temp.ask(bina,2),d=pg_temp.ask(bina,3);
select is(pg_temp.why(format('select pg_temp.till(%L,%L,%L)',bina,'T-3',pg_temp.ids(a,b))),'CHECK_ORDERS','every order has to be answered for') from f;
update f set s=pg_temp.till(bina,'T-3',pg_temp.ids(a,b,a),pg_temp.ids(d),90000);
select is(array[pg_temp.now(a)->>'bill',pg_temp.now(b)->>'bill',pg_temp.now(d)->>'payment'],array['T-3','T-3','unpaid'],'one bill pays two orders and leaves the third') from f;
select is(pg_temp.points(bina),90,'and earns once') from f;
select is(jsonb_array_length(pg_temp.now(d)->'bills'),0,'the third is not asked about a bill it was already told apart from') from f;
select is(pg_temp.pay(d)->>'earned','90','and earns for itself when it is paid') from f;
select is(pg_temp.points(bina),180,'which makes two bills') from f;

-- The order is paid in Orders first, and its bill is entered in Checkout later.
select pg_temp.fresh();
update f set a=pg_temp.ask(asha),s=null;
update f set a=pg_temp.pay_alone(a);
update f set d=to_jsonb(pg_temp.points(asha));
select is(a->>'bill',null,'an order paid under its own number names no other') from f;
select is(pg_temp.why(format('select pg_temp.till(%L,%L)',asha,'T-4')),'CHECK_ORDERS','the later bill is not saved without an answer') from f;
select is(v->0->>'counted','true','Checkout can say that it is counted') from f,public.cafe_bill_orders(org,shop,asha) v;
select is(v->0->>'earned','30','and what it earned') from f,public.cafe_bill_orders(org,shop,asha) v;
select is(pg_temp.why(format('select pg_temp.till(%L,%L,%L)',asha,'T-4',pg_temp.ids(a))),'CHECK_ORDERS','a counted order cannot be paid again by a bill') from f;
select is(pg_temp.points(asha),(d#>>'{}')::int,'so far nothing was added') from f;
select is(pg_temp.why(format('select pg_temp.till(%L,%L,null,%L)',asha,'T-4',pg_temp.ids(a))),'saved','a bill that is said to be another one is saved') from f;
select is(pg_temp.points(asha),(d#>>'{}')::int+20,'with its own points') from f;
select is(pg_temp.why(format('select pg_temp.till(%L,%L,null,null,20000,gen_random_uuid(),%L)',asha,'T-4',branch)),'saved','another outlet is not asked') from f;
select is(pg_temp.why(format('select pg_temp.till(%L,%L)',bina,'T-5')),'saved','nor is another customer') from f;
update public.orders set paid_at=now()-interval '25 hours' where id=(select (a->>'id')::uuid from f);
select is(pg_temp.why(format('select pg_temp.till(%L,%L)',asha,'T-6')),'saved','an order paid more than a day ago is not asked about') from f;
update public.orders set paid_at=now() where id=(select (a->>'id')::uuid from f);
select pg_temp.owner();
update f set s=public.cafe_correct(org,(select loyalty_sale_id from public.orders where id=(a->>'id')::uuid),'Wrong guest',gen_random_uuid(),bina);
select is(array[pg_temp.why(format('select pg_temp.till(%L,%L)',asha,'T-7')),pg_temp.why(format('select pg_temp.till(%L,%L)',bina,'T-8'))],array['saved','CHECK_ORDERS'],'after a correction, the one who holds the points is asked') from f;
select public.cafe_reverse_loyalty_sale(org,(s->>'id')::uuid,'Refunded',gen_random_uuid()) from f;
select is(pg_temp.why(format('select pg_temp.till(%L,%L)',bina,'T-8')),'saved','points that were taken back do not count') from f;

-- The bill is entered in Checkout first, by a guest who pays before the order is typed.
select pg_temp.fresh();
select pg_temp.waiter();
update f set s=pg_temp.till(asha,'P-1');
update f set a=pg_temp.ask(asha),b=pg_temp.ask(asha,2),d=to_jsonb(pg_temp.points(asha));
select ok((pg_temp.now(a)->'bills') @> jsonb_build_array(jsonb_build_object('id',s->>'id','receipt','P-1','amount',20000,'earned',20)),'Orders can show the bill') from f;
select is(pg_temp.why(format('select pg_temp.pay(%L)',a)),'CHECK_BILLS','the order is not marked paid without an answer') from f;
select is(pg_temp.now(a)->>'payment','unpaid','and stays unpaid') from f;
select is(pg_temp.why(format('select pg_temp.pay(%L,%L)',a,gen_random_uuid())),'CHECK_BILLS','a bill that does not exist is no answer') from f;
select is(pg_temp.pay(a,(s->>'id')::uuid)->>'bill','P-1','the bill pays the order') from f;
select is(pg_temp.points(asha),(d#>>'{}')::int,'and nothing is added') from f;
update f set s=pg_temp.now(b);
select is(pg_temp.pay(b,null,array(select (x->>'id')::uuid from jsonb_array_elements(s->'bills') x))->>'earned','60','an order said to be another bill earns for itself') from f;
update f set b=pg_temp.ask(asha);
update public.orders set created_at=now()+interval '1 minute' where id=(select (b->>'id')::uuid from f);
select ok(not (pg_temp.now(b)->'bills') @> '[{"receipt":"P-1"}]','the next round is not asked about the bill of the last one') from f;
update public.orders set created_at=now()+interval '2 hours' where id=(select (b->>'id')::uuid from f);
select is(jsonb_array_length(pg_temp.now(b)->'bills'),0,'nor about anything more than an hour old') from f;
update public.orders set created_at=now() where id=(select (b->>'id')::uuid from f);
select ok(not exists(select from jsonb_array_elements(pg_temp.now(b)->'bills') x where x->>'receipt' like 'ORD-%'),'the sale of another order is never offered') from f;
select is(pg_temp.why(format('select pg_temp.till(%L,%L,%L)',bina,'P-2',pg_temp.ids(b))),'CHECK_ORDERS','a bill cannot pay the order of someone else') from f;
update f set s=pg_temp.till(bina,'P-3',null,array(select q.id from cafe_private.bill_orders(org,shop,bina,now()) q));
select is(pg_temp.why(format('select pg_temp.pay(%L,%L)',b,s->>'id')),'CHECK_BILLS','nor can an order take the bill of someone else') from f;

-- Smaller things.
select is(pg_temp.till(asha,b->>'number',pg_temp.ids(b),array(select q.id from cafe_private.bill_orders(org,shop,asha,now()) q where q.counted))->>'receipt',b->>'number','the order number itself may stand on the bill') from f;
select is(pg_temp.now(b)->>'bill',null,'and is then nothing to name') from f;
update f set d=pg_temp.ask(asha);
update public.orders set status='cancelled' where id=(select (d->>'id')::uuid from f);
select ok(not exists(select from f,cafe_private.bill_orders(org,shop,asha,now()) q where q.id=(d->>'id')::uuid),'a cancelled order is not asked about');
update f set d=pg_temp.ask(bina);
update public.customers set active=false where id=(select bina from f);
select is(pg_temp.pay(d)->>'payment','paid','the order of someone who left is settled without a question') from f;
delete from cafe_private.selections where organisation_id=(select org from f);
select is(pg_temp.why(format('select public.cafe_bill_orders(%L,%L,%L)',org,shop,asha)),'Find the customer again before saving.','staff see the orders of a customer they looked up') from f;
select pg_temp.owner();
select is(pg_temp.why(format('select public.cafe_bill_orders(%L,%L,%L)',org,shop,asha)),'saved','an owner in Recovery needs no search') from f;
select is((select count(*)::int from pg_proc where pronamespace='public'::regnamespace and proname in ('cafe_record_loyalty_sale','cafe_order_update','cafe_bill_orders')),3,'the earlier forms are gone');
select ok(bool_and(not has_function_privilege('anon',oid,'EXECUTE') and has_function_privilege('authenticated',oid,'EXECUTE')),'and only people who signed in can use these') from pg_proc where pronamespace='public'::regnamespace and proname in ('cafe_record_loyalty_sale','cafe_order_update','cafe_bill_orders');
select ok(not has_function_privilege('authenticated','cafe_private.bill_orders(uuid,uuid,uuid,timestamptz)','EXECUTE') and not has_function_privilege('authenticated','cafe_private.order_bills(public.orders)','EXECUTE'),'the helpers stay inside the database');
select * from finish();
rollback;
