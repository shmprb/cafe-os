begin;
set local search_path = public, extensions;
select * from no_plan();

create temporary table f as
select gen_random_uuid() org, gen_random_uuid() shop, gen_random_uuid() branch, gen_random_uuid() daily, gen_random_uuid() far, gen_random_uuid() far_shop,
 gen_random_uuid() owner_id, gen_random_uuid() owner_session, gen_random_uuid() staff_id, gen_random_uuid() staff_session,
 gen_random_uuid() buyer, gen_random_uuid() buyer_session, gen_random_uuid() friend, gen_random_uuid() friend_session,
 gen_random_uuid() asha, gen_random_uuid() bina, gen_random_uuid() far_asha, gen_random_uuid() soup, gen_random_uuid() bread, gen_random_uuid() far_soup,
 gen_random_uuid() t1, gen_random_uuid() t2, gen_random_uuid() far_t1,
 repeat('a',32) token, repeat('b',32) token2, repeat('c',32) far_token, null::jsonb x, null::jsonb y, null::uuid req, null::uuid sale;
create function pg_temp.sign_as(actor uuid, session_id uuid, aal text) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'session_id', session_id, 'aal', aal, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.owner() returns void language sql as $$ select pg_temp.sign_as(owner_id,owner_session,'aal2') from f $$;
create function pg_temp.staff() returns void language sql as $$ select pg_temp.sign_as(staff_id,staff_session,'aal1') from f $$;
create function pg_temp.buyer() returns void language sql as $$ select pg_temp.sign_as(buyer,buyer_session,'aal1') from f $$;
create function pg_temp.basket(item uuid,quantity int default 1) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('id',item,'quantity',quantity)) $$;
-- These tests are about numbers and steps. Whoever asks says that every bill and order is a separate one. See one_bill.sql for that.
create function pg_temp.act(o jsonb,action text,why text default null) returns jsonb language sql as $$
 select public.cafe_order_update((o->>'id')::uuid,action,why,null,array(select b.id from public.orders x,cafe_private.order_bills(x) b where x.id=(o->>'id')::uuid))
$$;
create function pg_temp.finish(o jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
 perform pg_temp.act(o,'start_preparing'); perform pg_temp.act(o,'mark_ready'); perform pg_temp.act(o,'mark_served');
 return pg_temp.act(o,'mark_paid');
end $$;
-- Records a counter receipt the way Checkout does, and gives back the shown number or the refusal.
create function pg_temp.till(outlet uuid,who uuid,printed text,series text default null,on_day date default null,cafe uuid default null) returns text language plpgsql as $$
declare c uuid:=coalesce(cafe,(select org from f));
begin
 insert into cafe_private.selections values(c,outlet,who,auth.uid(),now()+interval '20 minutes') on conflict do nothing;
 return public.cafe_record_loyalty_sale(c,outlet,who,gen_random_uuid(),printed,30000,(select rule_id from public.organisations where id=c),null,series,on_day,
  null,array(select q.id from cafe_private.bill_orders(c,outlet,who,now()) q))->>'receipt';
exception when raise_exception then return sqlerrm;
end $$;

insert into auth.users(id,email,email_confirmed_at)
select owner_id,'repairs-owner@example.test',now() from f union all select staff_id,'repairs-staff@example.test',now() from f
union all select buyer,'canary-buyer@example.test',now() from f union all select friend,'repairs-friend@example.test',now() from f;
insert into auth.sessions(id,user_id) select owner_session,owner_id from f union all select staff_session,staff_id from f
union all select buyer_session,buyer from f union all select friend_session,friend from f;
select pg_temp.owner();
insert into public.organisations(id,name,ready) select org,'Repairs',true from f union all select far,'Elsewhere',true from f;
insert into public.organisation_memberships(organisation_id,user_id,role) select org,owner_id,'owner' from f union all select org,staff_id,'staff' from f union all select far,owner_id,'owner' from f;
insert into public.outlets(organisation_id,id,name,numbering) select org,shop,'Counter','unique' from f union all select org,branch,'Branch','unique' from f
union all select org,daily,'Daily counter','daily' from f union all select far,far_shop,'Far counter','unique' from f;
insert into public.outlet_assignments(organisation_id,outlet_id,user_id) select org,shop,staff_id from f;
insert into public.customers(organisation_id,id,registration_outlet_id,display_name) select org,asha,shop,'Canary Asha' from f union all select org,bina,shop,'Bina' from f union all select far,far_asha,far_shop,'Asha far' from f;
insert into public.loyalty_accounts(organisation_id,customer_id) select org,asha from f union all select org,bina from f union all select far,far_asha from f;
insert into cafe_private.customer_contacts(organisation_id,customer_id,phone) select org,asha,'+919811122233' from f union all select org,bina,'+919811122244' from f union all select far,far_asha,'+919811122233' from f;
insert into cafe_private.customer_portal_links(organisation_id,customer_id,user_id) select org,asha,buyer from f union all select org,bina,friend from f union all select far,far_asha,buyer from f;
insert into public.menu_items(organisation_id,id,name,category,price_paise) select org,soup,'Soup','Food',30000 from f union all select org,bread,'Bread','Food',10000 from f union all select far,far_soup,'Soup','Food',30000 from f;
insert into public.dining_tables(organisation_id,id,outlet_id,label,token) select org,t1,shop,'1',token from f union all select org,t2,daily,'2',token2 from f union all select far,far_t1,far_shop,'1',far_token from f;

-- Access stays as it was.
select ok(not has_function_privilege('anon',p,'EXECUTE') and has_function_privilege('authenticated',p,'EXECUTE'),p||' is for signed-in people only')
from unnest(array['public.cafe_order_place(text,jsonb,text,uuid)','public.cafe_staff_order_create(uuid,uuid,uuid,uuid,jsonb,text,uuid)','public.cafe_orders(uuid,uuid)','public.cafe_export(uuid,uuid)']) p;
select is((select count(*)::int from pg_proc where pronamespace='cafe_private'::regnamespace and (has_function_privilege('anon',oid,'EXECUTE') or has_function_privilege('authenticated',oid,'EXECUTE'))),0,'private functions stay private');
select is((select count(*)::int from pg_proc where proname in ('cafe_order_place','cafe_staff_order_create','place_order')),3,'the forms without a submission id are gone');

-- Sending an order again.
select pg_temp.buyer();
update f set req=gen_random_uuid();
update f set x=public.cafe_order_place(token,jsonb_build_array(jsonb_build_object('id',soup,'quantity',1),jsonb_build_object('id',bread,'quantity',2)),' No salt ',req);
select is(jsonb_array_length(x->'items'),2,'a new order comes back with its lines') from f;
select is(public.cafe_order_place(token,jsonb_build_array(jsonb_build_object('quantity',2,'id',upper(bread::text)),jsonb_build_object('id',soup,'quantity',1)),'No salt',req)->>'id',x->>'id','the same order sent again is the first order, whatever the order of its lines') from f;
select is((select count(*)::int from public.orders where organisation_id=org),1,'only one ticket exists') from f;
select throws_ok(format('select public.cafe_order_place(%L,%L,%L,%L)',token,pg_temp.basket(soup,2),'No salt',req),'P0001','REQUEST_CONFLICT','the same id with other dishes is refused') from f;
select throws_ok(format('select public.cafe_order_place(%L,%L,%L,%L)',token,x->'items','No salt',req),'P0001','Check the order items and quantities.','lines without ids are refused') from f;
select throws_ok(format('select public.cafe_order_place(%L,%L,%L,%L)',token,jsonb_build_array(jsonb_build_object('id',soup,'quantity',1),jsonb_build_object('id',bread,'quantity',2)),'Extra salt',req),'P0001','REQUEST_CONFLICT','the same id with another note is refused') from f;
select throws_ok(format('select public.cafe_order_place(%L,%L,null,null)',token,pg_temp.basket(soup)),'P0001','A submission ID is required.','an order without an id is refused') from f;
select throws_ok(format('select public.cafe_order_place(%L,%L)',token,pg_temp.basket(soup)),'P0001','A submission ID is required.','the earlier form of the call is refused') from f;
select throws_ok(format('select public.cafe_order_place(%L,%L,null,%L)',token,jsonb_build_array(jsonb_build_object('id',soup,'quantity',1),jsonb_build_object('id',upper(soup::text),'quantity',1)),gen_random_uuid()),'P0001','Each menu item can appear once in an order.','one dish twice is refused in any letter case') from f;
select pg_temp.sign_as(friend,friend_session,'aal1') from f;
select throws_ok(format('select public.cafe_order_place(%L,%L,%L,%L)',token,jsonb_build_array(jsonb_build_object('id',soup,'quantity',1),jsonb_build_object('id',bread,'quantity',2)),'No salt',req),'P0001','REQUEST_CONFLICT','another customer cannot collect the order with its id') from f;
select pg_temp.buyer();
select isnt(public.cafe_order_place(far_token,pg_temp.basket(far_soup),null,req)->>'id',x->>'id','another restaurant keeps its own ids') from f;
update public.menu_items set price_paise=99900,active=false where id=(select soup from f);
update public.dining_tables set active=false where id=(select t1 from f);
select is(public.cafe_order_place(token,jsonb_build_array(jsonb_build_object('id',soup,'quantity',1),jsonb_build_object('id',bread,'quantity',2)),'No salt',req)->>'total','50000','a repeat still finds the order after the menu and table change') from f;
select throws_ok(format('select public.cafe_order_place(%L,%L,null,%L)',token,pg_temp.basket(bread),gen_random_uuid()),'P0001','This table QR is unavailable.','a paused table takes no new order') from f;
update public.dining_tables set active=true where id=(select t1 from f);
select throws_ok(format('select public.cafe_order_place(%L,%L,null,%L)',token,pg_temp.basket(soup),gen_random_uuid()),'P0001','That menu item is unavailable.','a paused dish takes no new order') from f;
update public.menu_items set price_paise=30000,active=true where id=(select soup from f);
select pg_temp.staff();
update f set req=gen_random_uuid();
update f set y=public.cafe_staff_order_create(org,shop,null,asha,pg_temp.basket(soup),null,req);
select is(public.cafe_staff_order_create(org,shop,null,asha,pg_temp.basket(soup),'',req)->>'id',y->>'id','a staff order sent again is the first order') from f;
select throws_ok(format('select public.cafe_staff_order_create(%L,%L,null,%L,%L,null,%L)',org,shop,bina,pg_temp.basket(soup),req),'P0001','REQUEST_CONFLICT','the same id for another customer is refused') from f;
select throws_ok(format('select public.cafe_staff_order_create(%L,%L,null,%L,%L)',org,shop,asha,pg_temp.basket(soup)),'P0001','A submission ID is required.','a staff order without an id is refused') from f;
select throws_ok(format('select public.cafe_staff_order_create(%L,%L,%L,%L,%L,null,%L)',org,shop,t2,asha,pg_temp.basket(soup),gen_random_uuid()),'P0001','Choose an active table.','a table at another outlet is refused') from f;
select throws_ok(format('select public.cafe_staff_order_create(%L,%L,null,%L,%L,null,%L)',org,shop,far_asha,pg_temp.basket(soup),gen_random_uuid()),'P0001','Customer unavailable.','a customer of another restaurant is refused') from f;
select throws_ok(format('select public.cafe_staff_order_create(%L,%L,null,%L,%L,null,%L)',org,shop,asha,pg_temp.basket(far_soup),gen_random_uuid()),'P0001','That menu item is unavailable.','a dish of another restaurant is refused') from f;
select ok(not exists(select from cafe_private.operation_requests where details::text ilike '%salt%'),'the note is not copied into the request record');

-- Ten open orders for each customer.
select pg_temp.buyer();
select lives_ok(format('select public.cafe_order_place(%L,%L,null,gen_random_uuid()) from generate_series(1,8)',token,pg_temp.basket(bread)),'a customer can have ten open orders') from f;
update f set req=gen_random_uuid();
select throws_ok(format('select public.cafe_order_place(%L,%L,null,%L)',token,pg_temp.basket(bread),req),'P0001','You already have 10 open orders here. Ask staff to help with the next one.','the eleventh is refused') from f;
select lives_ok(format('select public.cafe_order_place(%L,%L,null,gen_random_uuid())',far_token,pg_temp.basket(far_soup)),'the limit is for one restaurant') from f;
select pg_temp.staff();
select lives_ok(format('select public.cafe_staff_order_create(%L,%L,null,%L,%L,null,gen_random_uuid())',org,shop,asha,pg_temp.basket(bread)),'staff are not limited') from f;
select pg_temp.act(jsonb_build_object('id',id),'cancel','Changed their mind') from public.orders where organisation_id=(select org from f) and total_paise=10000 and unsettled;
select pg_temp.buyer();
select lives_ok(format('select public.cafe_order_place(%L,%L,null,%L)',token,pg_temp.basket(bread),req),'a refused id can be used once there is room') from f;

-- One key for a printed number.
select is(cafe_private.receipt_key(v),'R-1','the same number: '||n) from (values
 ('as printed','R-1'),('small letters','r-1'),('spaces around it','  R-1 '),('no-break space',E'R-1\u00A0'),('no-break hyphen',E'R\u20111'),('en dash',E'R\u20131'),('minus',E'R\u22121'),
 ('zero width space',E'R-1\u200B'),('soft hyphen',E'R\u00AD-1'),('byte order mark',E'\uFEFFR-1'),('right to left mark',E'\u200FR-1\u200E'),('wide letters',E'\uFF32\uFF0D\uFF11'),
 ('variation selector',E'R-1\uFE0F'),('tag character',E'R-1\U000E0041'),('tab and line end',E'\tR-1\r\n')) k(n,v);
select is(cafe_private.receipt_key(E'a \u3000 b\u20441'),'A B/1','separators inside a number are folded');
select is((select count(distinct cafe_private.receipt_key(v))::int from unnest(array['R-1','R1','R 1','R/1','R_1','R-01','R-10','R-1A','R.1','1-R']) v),10,'different numbers stay different');
select is((select count(*)::int from generate_series(1,65535) n where n not between 55296 and 57343
 and cafe_private.receipt_key(cafe_private.receipt_key('A'||chr(n)||'B')) is distinct from cafe_private.receipt_key('A'||chr(n)||'B')),0,'the key of a key is itself for every character');
select is(cafe_private.receipt_key(null),null,'no number has no key');
select pg_temp.owner();
select is(pg_temp.till(shop,asha,'R-1'),'R-1','the first receipt is recorded') from f;
select is(pg_temp.till(shop,bina,v),'DUPLICATE_RECEIPT','a look-alike is the same receipt') from f,unnest(array['r-1',E'R-1\u00A0',E'R\u20111',E'R-1\u200B',E'\uFF32-1']) v;
select is(pg_temp.till(shop,bina,E'\u200B\u00AD'),'Check the receipt and eligible subtotal.','a number with nothing to see is refused') from f;
select is(pg_temp.till(shop,bina,repeat(E'\uFDFA',64)),'Check the receipt and eligible subtotal.','a number that grows too long is refused') from f;
select is(pg_temp.till(shop,bina,E'inv\u20117'),upper(E'inv\u20117'),'the shown number keeps its own characters') from f;
select is(jsonb_array_length(public.cafe_history(org,null,null,null,v)),1,'Transactions finds a receipt by any look-alike') from f,unnest(array['INV-7','inv-7',E'nv\u20137',E'INV\u20117']) v;
select is(jsonb_array_length(public.cafe_history(org,null,null,null,'NOPE')),0,'a number that was never recorded is not found') from f;
select is(pg_temp.till(branch,bina,'R-1'),'R-1','another outlet has its own numbers') from f;
select is(pg_temp.till(daily,asha,'1','a-1',cafe_private.today()),cafe_private.today()||'/A-1/1','a daily number is recorded with its day and series') from f;
select is(pg_temp.till(daily,bina,E'1\u200B',E'A\u20111',cafe_private.today()),'DUPLICATE_RECEIPT','a look-alike series is the same series') from f;
select isnt(pg_temp.till(daily,bina,'1','A-1',cafe_private.today()-1),'DUPLICATE_RECEIPT','the same daily number on another day is another bill') from f;
select is((select count(*)::int from public.loyalty_receipts where repeat_no<>0),0,'new receipts never take a repeat number');

-- One bill, one set of points, whether the order or the counter comes first.
select pg_temp.staff();
update f set x=public.cafe_staff_order_create(org,shop,t1,asha,pg_temp.basket(soup),null,gen_random_uuid());
select pg_temp.owner();
select is(pg_temp.till(o,asha,x->>'number'),'This is the number of an open order. Mark it paid in Orders instead.','the counter does not take an open order') from f,unnest(array[shop,branch]) o;
select is(pg_temp.till(daily,asha,x->>'number','A',cafe_private.today()),'This is the number of an open order. Mark it paid in Orders instead.','nor does a daily counter') from f;
select is(x->>'points','none','an unpaid order has no points') from f;
update f set x=pg_temp.act(x,'mark_paid');
select is(x->>'earned','30','a paid order adds its points') from f;
select is(x->>'points','added','and says so') from f;
select is((select r.number||r.series_key||r.day_key from public.loyalty_receipts r join public.loyalty_sales s on s.receipt_id=r.id join public.orders o on o.loyalty_sale_id=s.id where o.id=(x->>'id')::uuid),x->>'number','the visible order number is the receipt') from f;
select is(public.cafe_history(org,null,null,null,x->>'number')->0->>'receipt',x->>'number','Transactions shows the order number') from f;
select is(pg_temp.till(o,asha,v),'DUPLICATE_RECEIPT','a paid order cannot earn again at the counter') from f,unnest(array[shop,branch]) o,unnest(array[x->>'number',lower(x->>'number'),replace(x->>'number','-',E'\u2011')]) v;
select is(pg_temp.till(daily,asha,x->>'number','A',cafe_private.today()),'DUPLICATE_RECEIPT','nor at a daily counter') from f;
select is(pg_temp.till(far_shop,far_asha,x->>'number',null,null,far),x->>'number','another restaurant may print the same number') from f;
update f set y=public.cafe_staff_order_create(org,daily,t2,bina,pg_temp.basket(soup),null,gen_random_uuid());
update f set y=pg_temp.act(y,'mark_paid');
select is(y->>'points','added','a daily outlet settles an order') from f;
select is(pg_temp.till(daily,bina,y->>'number','A',cafe_private.today()),'DUPLICATE_RECEIPT','and its number is taken there too') from f;
select is(pg_temp.act(y,'mark_paid')->>'earned','30','marking it paid twice changes nothing') from f;
update f set y=public.cafe_staff_order_create(org,shop,null,bina,pg_temp.basket(soup),null,gen_random_uuid());
select pg_temp.act(y,'cancel','Paid at the counter') from f;
select is(pg_temp.till(shop,bina,y->>'number'),y->>'number','the bill of a cancelled order can be recorded at the counter') from f;
update f set y=public.cafe_staff_order_create(org,shop,null,bina,pg_temp.basket(soup),null,gen_random_uuid());
insert into public.loyalty_receipts(organisation_id,outlet_id,number) select org,shop,y->>'number' from f;
select throws_ok(format('select pg_temp.act(%L,%L)',y,'mark_paid'),'P0001','DUPLICATE_RECEIPT','a number already recorded is not paid twice') from f;
select is(pg_temp.act(y,'cancel','Already recorded')->>'status','cancelled','and that order can still be closed') from f;

-- Points on an order follow the ledger.
update f set sale=(select loyalty_sale_id from public.orders where id=(x->>'id')::uuid);
insert into cafe_private.selections select org,shop,w,owner_id,now()+interval '20 minutes' from f,unnest(array[asha,bina]) w on conflict do nothing;
create function pg_temp.queue(o jsonb) returns text language sql as $$ select v->>'earned'||' '||(v->>'points') from f,jsonb_array_elements(public.cafe_orders(org,shop)) v where v->>'id'=o->>'id' $$;
select is(pg_temp.queue(x),'30 added','the queue shows points that stand') from f;
update f set sale=(public.cafe_correct(org,sale,'Wrong person',gen_random_uuid(),bina)->>'id')::uuid;
select is(pg_temp.queue(x),'0 moved','points moved to another customer') from f;
update f set sale=(public.cafe_correct(org,sale,'Right after all',gen_random_uuid(),asha)->>'id')::uuid;
select is(pg_temp.queue(x),'30 added','points moved back') from f;
select public.cafe_reverse_loyalty_sale(org,sale,'Refunded',gen_random_uuid()) from f;
select is(pg_temp.queue(x),'0 reversed','points taken back') from f;
select pg_temp.buyer();
select is((select v->>'points' from f,jsonb_array_elements(public.cafe_order_table(token)->'orders') v where v->>'id'=x->>'id'),'reversed','the customer sees the same') from f;
select pg_temp.owner();
select public.cafe_set_earn_rate(org,0) from f;
update f set y=public.cafe_staff_order_create(org,shop,null,bina,pg_temp.basket(soup),null,gen_random_uuid());
select is(pg_temp.act(y,'mark_paid')->>'points','none','an order that earns nothing has no points') from f;
select public.cafe_set_earn_rate(org,10) from f;

-- Closing an outlet.
select throws_ok(format('select public.cafe_manage_team(%L,%L,%L,null,%L,%L,false)',org,'edit_outlet',daily,'Daily counter','daily'),'P0001','1 order is still open at this outlet. In Orders, finish and mark each one paid, or cancel it. Then close the outlet.','an outlet with an open order stays open') from f;
select public.cafe_staff_order_create(org,daily,null,bina,pg_temp.basket(soup),null,gen_random_uuid()) from f;
select throws_like(format('select public.cafe_manage_team(%L,%L,%L,null,%L,%L,false)',org,'edit_outlet',daily,'Daily counter','daily'),'2 orders are still open at this outlet.%','the refusal counts them') from f;
select lives_ok(format('select public.cafe_manage_team(%L,%L,%L,null,%L,%L,true)',org,'edit_outlet',daily,'Daily till','daily'),'it can still be renamed') from f;
select pg_temp.finish(jsonb_build_object('id',id)) from public.orders where outlet_id=(select daily from f) and payment_status='unpaid';
select pg_temp.act(jsonb_build_object('id',id),a) from public.orders o,unnest(array['start_preparing','mark_ready','mark_served']) with ordinality s(a,n) where o.outlet_id=(select daily from f) and o.status='received' order by n;
select lives_ok(format('select public.cafe_manage_team(%L,%L,%L,null,%L,%L,false)',org,'edit_outlet',daily,'Daily till','daily'),'it closes once every order is finished') from f;
select lives_ok(format('select public.cafe_manage_team(%L,%L,%L,null,%L,%L,false)',org,'edit_outlet',daily,'Old till','daily'),'a closed outlet can be renamed') from f;
select throws_ok(format('select public.cafe_staff_order_create(%L,%L,null,%L,%L,null,%L)',org,daily,bina,pg_temp.basket(soup),gen_random_uuid()),'42501',null,'a closed outlet takes no orders') from f;

-- A long trading history.
insert into public.orders(organisation_id,outlet_id,customer_id,order_number,channel,created_by,total_paise,status,payment_status,created_at,updated_at)
select org,branch,bina,'OLD-'||n,'staff',staff_id,10000,case when n%10=0 then 'cancelled' when n in (4999,4998) then 'served' when n=4997 then 'ready' else 'served' end,
 case when n%10=0 or n=4999 then 'unpaid' else 'paid' end,now()-n*interval '15 minutes',now()-n*interval '14 minutes' from f,generate_series(1,5000) n;
insert into public.order_items(organisation_id,order_id,name,price_paise,quantity,line_total) select organisation_id,id,'Soup',10000,1,10000 from public.orders where order_number like 'OLD-%';
analyze public.orders; analyze public.order_items;
update f set x=public.cafe_orders(org,branch);
select is(jsonb_array_length(x),32,'the queue is every open order and the last thirty finished') from f;
select is((select array_agg(v->>'number' order by n) from f,jsonb_array_elements(x) with ordinality q(v,n) where v->>'number' in ('OLD-4999','OLD-4997')),array['OLD-4997','OLD-4999'],'an open order never ages out') from f;
select ok((select bool_and(a>=b) from (select (v->>'at')::timestamptz a,lead((v->>'at')::timestamptz) over(order by n) b from f,jsonb_array_elements(x) with ordinality q(v,n)) z where b is not null),'newest first');
select ok(length(x::text)<20000,'the answer stays small') from f;
select ok((select bool_and(v->>'outlet_id'=branch::text) from f,jsonb_array_elements(x) v),'only this outlet');
create function pg_temp.plan_of(q text) returns text language plpgsql as $$ declare r text; line text; begin for line in execute 'explain '||q loop r:=concat_ws(e'\n',r,line); end loop; return r; end $$;
select matches(pg_temp.plan_of(format('select * from public.orders where organisation_id=%L and outlet_id=%L and unsettled',org,branch)),'unsettled_orders','open orders are read through their own index') from f;
select matches(pg_temp.plan_of(format('select * from public.orders where organisation_id=%L and outlet_id=%L and not unsettled order by updated_at desc limit 30',org,branch)),'finished_orders','so are the last finished ones') from f;

-- Customer data. Every table that leads back to a customer is listed with where the export shows it and what is left after erasure.
create temporary table accounted(source text primary key,shown text,kept boolean);
insert into accounted values
 ('customers','registration',true),('loyalty_accounts','customer',true),('cafe_private.customer_contacts','phone',false),
 ('cafe_private.customer_portal_links','portal',false),('cafe_private.customer_portal_invites','portal_invitation',false),
 ('cafe_private.customer_consent_events','consent',true),('cafe_private.privacy_requests','privacy_requests',true),
 ('loyalty_sales','transactions',true),('loyalty_reversals','transactions',true),('loyalty_ledger','points',true),
 ('cafe_private.reward_requests','reward_requests',true),('orders','orders',true),('order_items','orders',true),
 ('cafe_private.members','preferences',false),('cafe_private.permissions','message_choices',false),('cafe_private.ratings','feedback',false),
 ('cafe_private.referrals','referrals',false),('cafe_private.deliveries','offers',false),
 -- Which customer a cashier has open for the next twenty minutes. Nothing in it describes the customer.
 ('cafe_private.selections',null,false);
create temporary view customer_tables as
with recursive linked(t) as (select 'public.customers'::regclass::oid union select k.conrelid from pg_constraint k join linked on k.confrelid=linked.t where k.contype='f')
select t from linked union select a.attrelid from pg_attribute a join pg_class r on r.oid=a.attrelid and r.relkind in ('r','p') join pg_namespace n on n.oid=r.relnamespace
where n.nspname in ('public','cafe_private','cafe_commerce','cafe_admin') and a.attname in ('customer_id','customer','person','sponsor') and not a.attisdropped;
select bag_eq('select t::regclass::text from customer_tables','select source from accounted','every table that leads back to a customer is accounted for');
create table public.zz_new_customer_table(org uuid,who uuid,foreign key(org,who) references public.loyalty_accounts);
select is((select count(*)::int from customer_tables where t::regclass::text not in (select source from accounted)),1,'a new table that is left out would fail the line above');
drop table public.zz_new_customer_table;

insert into cafe_private.customer_portal_invites(token_hash,organisation_id,customer_id,email,issuer) select sha256('x'),org,asha,'canary-invite@example.test',owner_id from f;
insert into cafe_private.customer_consent_events(organisation_id,customer_id,actor,action) select org,asha,staff_id,'join' from f;
select public.cafe_reward(org,'save',null,'Premium coffee','Regular',1000,30000,gen_random_uuid()) from f;
insert into cafe_private.reward_requests(organisation_id,outlet_id,customer_id,creator,request_id,rule_id,reward_version,amount)
select org,shop,asha,staff_id,gen_random_uuid(),g.rule_id,w.current_version,30000 from f join public.organisations g on g.id=f.org join public.loyalty_rewards w on w.organisation_id=f.org;
select public.cafe_marketing(org,'brand','{"title":"Club","colour":"#224466","logo":"","review":"","reward":"Cookie"}') from f;
insert into cafe_private.referrals(org,person,sponsor,reward) select org,bina,asha,'Cookie' from f;
select pg_temp.buyer();
select public.cafe_club(org,'preferences','{"sms":true,"whatsapp":false,"birthday":"02-29","anniversary":"10-20"}') from f;
select public.cafe_club(org,'feedback','{"stars":2,"note":"Canary was unhappy"}') from f;
update f set x=public.cafe_order_place(token,pg_temp.basket(soup),'Canary, call 9811122233',gen_random_uuid());
update f set y=public.cafe_order_place(token,pg_temp.basket(soup),'For Canary',gen_random_uuid());
select pg_temp.owner();
select public.cafe_marketing(org,'create',jsonb_build_object('id',gen_random_uuid(),'title','Offer','channel','portal','audience','all','recurring',false,'body','Welcome','gift','Tea','template','','rate',0)) from f;
select cafe_private.run_campaigns(org) from f;
select pg_temp.act(y,'cancel','Canary left') from f;
select pg_temp.buyer();
select public.cafe_privacy(org,'erasure') from f;
select pg_temp.owner();
create temporary table sent as select public.cafe_export(org,asha) v from f;
select ok(coalesce(v->shown,'null') not in ('null','[]','{}'),source||' is in the export') from sent,accounted where shown is not null;
select is(v->'preferences'->>'birthday','02-29','the export has the saved birthday') from sent;
select ok(v->'orders' @> '[{"note":"Canary, call 9811122233"}]' and v->'orders' @> '[{"reason":"Canary left"}]' and v->'orders'->0->'items'->0->>'name' is not null,'orders come with dishes, notes and reasons') from sent;
select ok(v::text !~ 'Bina|9811122244' and position((select bina::text from f) in v::text)=0,'nothing about another customer is in the export') from sent;
select throws_ok(format('select public.cafe_export(%L,%L)',far,asha),'P0001','Customer unavailable.','a customer cannot be exported through another restaurant') from f;

-- Which tables still hold a row for the customer, and where any of their own words are left.
create function pg_temp.held() returns text[] language plpgsql as $$
declare k record; hit boolean; found text[]:='{}';
begin
 for k in select n.conrelid::regclass::text t,(select attname from pg_attribute where attrelid=n.conrelid and attnum=n.conkey[1]) a,(select attname from pg_attribute where attrelid=n.conrelid and attnum=n.conkey[2]) b
  from pg_constraint n where n.contype='f' and n.confrelid in ('public.customers'::regclass,'public.loyalty_accounts'::regclass) loop
  execute format('select exists(select from %s where %I=$1 and %I=$2)',k.t,k.a,k.b) into hit using (select org from f),(select asha from f);
  if hit then found:=found||k.t; end if;
 end loop;
 return array(select distinct unnest(found) order by 1);
end $$;
create function pg_temp.words_left() returns text[] language plpgsql as $$
declare t text; hit boolean; found text[]:='{}';
begin
 for t in select r.oid::regclass::text from pg_class r join pg_namespace n on n.oid=r.relnamespace where r.relkind='r' and n.nspname in ('public','cafe_private','cafe_commerce','cafe_admin') loop
  execute format('select exists(select from %s z where to_jsonb(z)::text ~* ''canary|9811122233'' and to_jsonb(z)::text !~ %L)',t,(select far::text from f)) into hit;
  if hit then found:=found||t; end if;
 end loop;
 return found;
end $$;
select is(array(select unnest(pg_temp.words_left()) order by 1),array['cafe_audit_events','cafe_private.customer_contacts','cafe_private.customer_portal_invites','cafe_private.ratings','customers','orders'],'the search finds the customer before erasure');
select public.cafe_close_case(org,(v->>'id')::uuid,'Checked in person') from f,jsonb_array_elements(public.cafe_cases(org)) v;
select is(pg_temp.words_left(),'{}'::text[],'no table keeps the customer''s name, number, email or words after erasure');
select is(pg_temp.held(),array(select source from accounted where kept and source not in ('customers','loyalty_reversals','loyalty_ledger','order_items') order by 1),'only the tables marked as kept still have a row');
select is((select jsonb_agg(distinct jsonb_build_array(v->>'customer',v->>'note',v->'reason')) from f,jsonb_array_elements(public.cafe_orders(org,shop)) v where v->>'customer_id'=asha::text),'[["Former customer","",null]]','staff no longer see a name, note or reason') from f;
select is((select count(*)::int from f join public.loyalty_ledger l on l.customer_id=asha),6,'points history is kept') from f;
select isnt((select display_name from public.customers where id=far_asha),'Former customer','the same person at another restaurant is untouched') from f;

-- Leaving: words on finished orders go at once, the kitchen keeps the note it is working from.
select pg_temp.sign_as(friend,friend_session,'aal1') from f;
update f set x=public.cafe_order_place(token,pg_temp.basket(soup),'No nuts',gen_random_uuid()),y=public.cafe_order_place(token,pg_temp.basket(bread),'By the window',gen_random_uuid());
select pg_temp.owner();
select pg_temp.act(y,'cancel','Moved table') from f;
select pg_temp.sign_as(friend,friend_session,'aal1') from f;
select public.cafe_privacy(org,'withdraw') from f;
select is((select array_agg(note||coalesce(cancelled_reason,'') order by note) from public.orders where id in ((x->>'id')::uuid,(y->>'id')::uuid)),array['','No nuts'],'only the open order keeps its note') from f;
select ok(not exists(select from public.cafe_audit_events e where e.subject_id=(y->>'id')::uuid and e.details ? 'reason'),'the log drops the reason and keeps the event') from f;
select pg_temp.owner();
select public.cafe_close_case(org,(v->>'id')::uuid,'Left') from f,jsonb_array_elements(public.cafe_cases(org)) v;
select is((select note from public.orders where id=(x->>'id')::uuid),'','closing the case clears the rest') from f;

-- Yearly dates.
select is(cafe_private.falls_on(d,n),w,concat(d,' on ',n)) from (values
 ('2000-02-29'::date,'2027-02-28'::date,true),('2000-02-29','2027-03-01',false),('2000-02-29','2027-02-27',false),('2000-02-29','2028-02-29',true),('2000-02-29','2028-02-28',false),
 ('2000-02-29','2100-02-28',true),('2000-02-28','2027-02-28',true),('2000-02-28','2028-02-29',false),('2000-03-01','2027-03-01',true),('2000-12-31','2027-12-31',true),('2000-12-31','2027-01-01',false),(null,'2027-02-28',null)) k(d,n,w);
select is((select count(*)::int from generate_series(0,366) d,generate_series(2027,2030) y where '2000-01-01'::date+d<'2001-01-01'
 and (select count(*) from generate_series(make_date(y,1,1),make_date(y,12,31),interval '1 day') n where cafe_private.falls_on('2000-01-01'::date+d,n::date))<>1),0,'every saved date falls on exactly one day of every year');
select is((select count(*)::int from regexp_matches(pg_get_viewdef('cafe_private.audience'::regclass),'falls_on','g')),2,'birthdays and anniversaries share the rule');

-- Links between tables can be followed without reading the whole table.
select is((select array_agg(k.conrelid::regclass||' '||k.conname order by 1) from pg_constraint k join pg_namespace n on n.oid=k.connamespace
 where k.contype='f' and n.nspname in ('public','cafe_private','cafe_commerce','cafe_admin') and k.conname not in ('purchases_plan_code_fkey','subscriptions_plan_code_fkey')
 and not exists(select from pg_index i where i.indrelid=k.conrelid and i.indpred is null and (case when k.confrelid in ('public.customers'::regclass,'public.loyalty_accounts'::regclass,'auth.users'::regclass)
  then (select count(*) from unnest((i.indkey::int2[])[0:cardinality(k.conkey)-1]) c where c=any(k.conkey))=cardinality(k.conkey) else i.indkey[0]=any(k.conkey) end))),null,'every link has an index, and a link to a person has one for the whole link');

select * from finish();
rollback;
