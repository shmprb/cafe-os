-- Table ordering: owner-managed menu and table QR codes, signed-in customer
-- table orders, staff-placed orders, a preparation queue, and loyalty points
-- when an order is marked paid at the counter.

create table public.menu_items (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null references public.organisations(id),
 name text not null check(length(btrim(name)) between 1 and 100),
 description text not null default '' check(length(description)<=240),
 category text not null default 'Drinks' check(length(btrim(category)) between 1 and 40),
 price_paise bigint not null check(price_paise between 100 and 100000000),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organisation_id,id)
);

create table public.dining_tables (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null,
 outlet_id uuid not null,
 label text not null check(length(btrim(label)) between 1 and 30),
 token text not null unique check(token ~ '^[0-9a-f]{32}$'),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(organisation_id,id),
 foreign key(organisation_id,outlet_id) references public.outlets(organisation_id,id)
);

create sequence cafe_private.order_number_seq;

create table public.orders (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null,
 outlet_id uuid not null,
 table_id uuid,
 customer_id uuid not null,
 order_number text not null unique,
 channel text not null check(channel in ('qr','staff')),
 created_by uuid not null,
 note text not null default '' check(length(note)<=240),
 status text not null default 'received' check(status in ('received','preparing','ready','served','cancelled')),
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','paid')),
 total_paise bigint not null check(total_paise between 1 and 100000000),
 cancelled_reason text,
 cancelled_by uuid,
 cancelled_at timestamptz,
 paid_by uuid,
 paid_at timestamptz,
 loyalty_sale_id uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organisation_id,id),
 foreign key(organisation_id,outlet_id) references public.outlets(organisation_id,id),
 foreign key(organisation_id,table_id) references public.dining_tables(organisation_id,id),
 foreign key(organisation_id,customer_id) references public.loyalty_accounts(organisation_id,customer_id),
 foreign key(organisation_id,loyalty_sale_id) references public.loyalty_sales(organisation_id,id)
);

create table public.order_items (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null,
 order_id uuid not null,
 menu_item_id uuid,
 name text not null,
 price_paise bigint not null check(price_paise between 100 and 100000000),
 quantity integer not null check(quantity between 1 and 20),
 line_total bigint not null check(line_total=price_paise*quantity),
 unique(organisation_id,id),
 foreign key(organisation_id,order_id) references public.orders(organisation_id,id) on delete cascade,
 foreign key(organisation_id,menu_item_id) references public.menu_items(organisation_id,id)
);
create index orders_by_outlet on public.orders(organisation_id,outlet_id,created_at desc);
create index order_items_by_order on public.order_items(organisation_id,order_id);

alter table public.menu_items enable row level security;
alter table public.dining_tables enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
revoke all on public.menu_items,public.dining_tables,public.orders,public.order_items from public,anon,authenticated;
revoke all on sequence cafe_private.order_number_seq from public,anon,authenticated;

create function cafe_private.menu_catalog(c uuid, include_inactive boolean default false) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'description',m.description,'category',m.category,'price',m.price_paise,'active',m.active)
   order by m.category,m.name,m.id),'[]'::jsonb)
 from public.menu_items m where m.organisation_id=c and (m.active or include_inactive)
$$;

create function cafe_private.order_json(o public.orders) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
  'id',o.id,'number',o.order_number,'channel',o.channel,'status',o.status,'payment',o.payment_status,
  'total',o.total_paise,'note',o.note,'at',o.created_at,'outlet',g.name,'outlet_id',o.outlet_id,
  'table',(select t.label from public.dining_tables t where t.organisation_id=o.organisation_id and t.id=o.table_id),
  'table_id',o.table_id,'customer',x.display_name,'customer_id',o.customer_id,
  'earned',coalesce((select s.earned_points from public.loyalty_sales s where s.organisation_id=o.organisation_id and s.id=o.loyalty_sale_id),0),
  'reason',o.cancelled_reason,
  'items',coalesce((select jsonb_agg(jsonb_build_object('name',i.name,'price',i.price_paise,'quantity',i.quantity,'line_total',i.line_total) order by i.id)
    from public.order_items i where i.organisation_id=o.organisation_id and i.order_id=o.id),'[]'::jsonb)
 )
 from public.outlets g join public.customers x on x.organisation_id=o.organisation_id and x.id=o.customer_id
 where g.organisation_id=o.organisation_id and g.id=o.outlet_id
$$;

create function public.cafe_menu(c uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform cafe_private.assert_access(c,null,true);
 return cafe_private.menu_catalog(c,true);
end $$;

create function public.cafe_menu_manage(c uuid,op text,target uuid default null,item_name text default null,description text default null,
 category text default null,price bigint default null,enabled boolean default true) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,true); clean_name text:=btrim(coalesce(item_name,'')); clean_desc text:=btrim(coalesce(description,''));
 clean_cat text:=coalesce(nullif(btrim(coalesce(category,'')),''),'Drinks'); tid uuid;
begin
 perform 1 from public.organisations where id=c for update;
 if op='save' then
  if length(clean_name) not between 1 and 100 then raise exception 'Enter a menu item name up to 100 characters.'; end if;
  if length(clean_desc)>240 then raise exception 'Keep the description under 240 characters.'; end if;
  if length(clean_cat) not between 1 and 40 then raise exception 'Enter a category up to 40 characters.'; end if;
  if price is null or price not between 100 and 100000000 then raise exception 'Enter a menu price between ₹1 and ₹10,00,000.'; end if;
  if target is null then
   insert into public.menu_items(organisation_id,name,description,category,price_paise,active) values(c,clean_name,clean_desc,clean_cat,price,coalesce(enabled,true)) returning id into tid;
  else
   update public.menu_items set name=clean_name,description=clean_desc,category=clean_cat,price_paise=price,active=coalesce(enabled,true),updated_at=now()
    where organisation_id=c and id=target returning id into tid;
   if tid is null then raise exception 'Menu item unavailable.'; end if;
  end if;
  perform cafe_private.log_event(c,'menu_saved',tid,null,null,jsonb_build_object('name',clean_name,'price',price));
  return tid;
 elsif op in ('pause','resume') then
  update public.menu_items set active=(op='resume'),updated_at=now() where organisation_id=c and id=target returning id into tid;
  if tid is null then raise exception 'Menu item unavailable.'; end if;
  perform cafe_private.log_event(c,'menu_'||op,tid,null,null,'{}');
  return tid;
 else raise exception 'Unknown menu action.'; end if;
end $$;

create function public.cafe_tables(c uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform cafe_private.assert_access(c,null,true);
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'outlet_id',t.outlet_id,'outlet',o.name,'label',t.label,'active',t.active,'token',t.token) order by o.name,t.label),'[]'::jsonb)
 into result from public.dining_tables t join public.outlets o on o.organisation_id=t.organisation_id and o.id=t.outlet_id where t.organisation_id=c;
 return result;
end $$;

create function public.cafe_manage_table(c uuid,op text,target uuid default null,outlet uuid default null,label text default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,true); clean text:=btrim(coalesce(label,'')); o uuid; tid uuid;
begin
 perform 1 from public.organisations where id=c for update;
 if op='add' then
  if outlet is null or not exists(select from public.outlets where organisation_id=c and id=outlet and active) then raise exception 'Choose an active outlet.'; end if;
  if length(clean) not between 1 and 30 then raise exception 'Enter a table name up to 30 characters.'; end if;
  if exists(select from public.dining_tables t where t.organisation_id=c and t.outlet_id=outlet and lower(t.label)=lower(clean)) then raise exception 'A table with this name already exists at the outlet.'; end if;
  insert into public.dining_tables(organisation_id,outlet_id,label,token) values(c,outlet,clean,md5(gen_random_uuid()::text||clock_timestamp()::text)) returning id into tid;
  perform cafe_private.log_event(c,'table_added',tid,outlet,null,jsonb_build_object('label',clean));
  return tid;
 elsif op in ('edit','pause','resume') then
  select outlet_id into o from public.dining_tables t where t.organisation_id=c and t.id=target for update;
  if not found then raise exception 'Table unavailable.'; end if;
  if op='edit' then
   if length(clean) not between 1 and 30 then raise exception 'Enter a table name up to 30 characters.'; end if;
   if exists(select from public.dining_tables t where t.organisation_id=c and t.outlet_id=o and lower(t.label)=lower(clean) and t.id<>target) then raise exception 'A table with this name already exists at the outlet.'; end if;
   update public.dining_tables t set label=clean where t.organisation_id=c and t.id=target;
  elsif op='pause' then
   update public.dining_tables t set active=false where t.organisation_id=c and t.id=target;
  else
   update public.dining_tables t set active=true where t.organisation_id=c and t.id=target;
  end if;
  perform cafe_private.log_event(c,'table_'||op,target,o,null,jsonb_build_object('label',clean,'active',op<>'pause'));
  return target;
 else raise exception 'Unknown table action.'; end if;
end $$;

create function cafe_private.place_order(c uuid,o uuid,tbl uuid,k uuid,channel text,items jsonb,note text) returns public.orders
language plpgsql security definer set search_path='' as $$
declare v public.orders; e jsonb; mi public.menu_items; ids uuid[]:=array[]::uuid[]; names text[]:='{}'; prices bigint[]:='{}'; qtys int[]:='{}';
 total bigint:=0; clean_note text:=btrim(coalesce(note,'')); seq bigint; i int;
begin
 if items is null or jsonb_typeof(items)<>'array' or jsonb_array_length(items) not between 1 and 30 then raise exception 'Add at least one menu item.'; end if;
 if length(clean_note)>240 then raise exception 'Keep the order note under 240 characters.'; end if;
 for e in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(e)<>'object' or (e->>'id') is null or (e->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or (e->>'quantity') is null or (e->>'quantity') !~ '^[0-9]{1,2}$' then raise exception 'Check the order items and quantities.'; end if;
  if (e->>'quantity')::int not between 1 and 20 then raise exception 'Check the order items and quantities.'; end if;
  if (e->>'id')::uuid = any(ids) then raise exception 'Each menu item can appear once in an order.'; end if;
  select * into mi from public.menu_items m where m.organisation_id=c and m.id=(e->>'id')::uuid and m.active;
  if not found then raise exception 'That menu item is unavailable.'; end if;
  ids:=array_append(ids,mi.id); names:=array_append(names,mi.name); prices:=array_append(prices,mi.price_paise); qtys:=array_append(qtys,(e->>'quantity')::int);
  total:=total+mi.price_paise*(e->>'quantity')::int;
 end loop;
 if total not between 1 and 100000000 then raise exception 'Check the order total.'; end if;
 seq:=nextval('cafe_private.order_number_seq');
 insert into public.orders(organisation_id,outlet_id,table_id,customer_id,order_number,channel,created_by,note,total_paise)
 values(c,o,tbl,k,'ORD-'||lpad(seq::text,6,'0'),channel,auth.uid(),clean_note,total) returning * into v;
 for i in 1..array_length(ids,1) loop
  insert into public.order_items(organisation_id,order_id,menu_item_id,name,price_paise,quantity,line_total)
  values(c,v.id,ids[i],names[i],prices[i],qtys[i],prices[i]*qtys[i]);
 end loop;
 perform cafe_private.log_event(c,'order_placed',v.id,o,null,jsonb_build_object('order_number',v.order_number,'channel',channel,'table',tbl));
 return v;
end $$;

create function public.cafe_order_table(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t public.dining_tables; c uuid; k uuid; result jsonb;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{32}$' then raise exception 'This table QR is unavailable.'; end if;
 select * into t from public.dining_tables where token=p_token and active;
 if not found then raise exception 'This table QR is unavailable.'; end if;
 if not exists(select from public.outlets o join public.organisations g on g.id=o.organisation_id where o.organisation_id=t.organisation_id and o.id=t.outlet_id and o.active and g.active and g.ready) then
  raise exception 'This table is not taking orders right now.';
 end if;
 c:=t.organisation_id;
 k:=cafe_private.me(c);
 select jsonb_build_object(
  'cafe',(select jsonb_build_object('id',id,'name',name) from public.organisations where id=c),
  'outlet',(select jsonb_build_object('id',id,'name',name) from public.outlets where organisation_id=c and id=t.outlet_id),
  'table',jsonb_build_object('id',t.id,'label',t.label),
  'customer',(select jsonb_build_object('id',x.id,'name',x.display_name) from public.customers x where x.organisation_id=c and x.id=k),
  'menu',cafe_private.menu_catalog(c,false),
  'orders',coalesce((select jsonb_agg(cafe_private.order_json(o) order by o.created_at desc) from public.orders o
    where o.organisation_id=c and o.outlet_id=t.outlet_id and o.table_id=t.id and o.customer_id=k
      and o.created_at>now()-interval '6 hours' and o.status<>'cancelled'),'[]'::jsonb)
 ) into result;
 return result;
end $$;

create function public.cafe_order_place(p_token text,p_items jsonb,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t public.dining_tables; c uuid; k uuid; v public.orders;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{32}$' then raise exception 'This table QR is unavailable.'; end if;
 select * into t from public.dining_tables where token=p_token and active;
 if not found then raise exception 'This table QR is unavailable.'; end if;
 if not exists(select from public.outlets o join public.organisations g on g.id=o.organisation_id where o.organisation_id=t.organisation_id and o.id=t.outlet_id and o.active and g.active and g.ready) then
  raise exception 'This table is not taking orders right now.';
 end if;
 c:=t.organisation_id;
 k:=cafe_private.me(c);
 v:=cafe_private.place_order(c,t.outlet_id,t.id,k,'qr',p_items,p_note);
 return cafe_private.order_json(v);
end $$;

create function public.cafe_order_context(c uuid,o uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform cafe_private.assert_access(c,o,false);
 return jsonb_build_object(
  'cafe',(select jsonb_build_object('id',id,'name',name) from public.organisations where id=c),
  'outlet',(select jsonb_build_object('id',id,'name',name) from public.outlets where organisation_id=c and id=o),
  'tables',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label) order by label) from public.dining_tables where organisation_id=c and outlet_id=o and active),'[]'::jsonb),
  'menu',coalesce((select cafe_private.menu_catalog(c,false)),'[]'::jsonb)
 );
end $$;

create function public.cafe_staff_order_create(c uuid,o uuid,table_id uuid,customer uuid,items jsonb,note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.orders;
begin
 perform cafe_private.assert_access(c,o,false);
 if not exists(select from public.organisations where id=c and active and ready) then raise exception 'Activate loyalty before taking orders.'; end if;
 if table_id is not null and not exists(select from public.dining_tables where organisation_id=c and outlet_id=o and id=table_id and active) then raise exception 'Choose an active table.'; end if;
 if not exists(select from public.customers x join public.loyalty_accounts a on a.organisation_id=x.organisation_id and a.customer_id=x.id where x.organisation_id=c and x.id=customer and x.active) then raise exception 'Choose an active customer.'; end if;
 v:=cafe_private.place_order(c,o,table_id,customer,'staff',items,note);
 return cafe_private.order_json(v);
end $$;

create function public.cafe_orders(c uuid,o uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform cafe_private.assert_access(c,o,false);
 select coalesce(jsonb_agg(cafe_private.order_json(ord) order by ord.created_at desc),'[]'::jsonb) into result
 from public.orders ord where ord.organisation_id=c and ord.outlet_id=o and ord.created_at>now()-interval '30 days';
 return result;
end $$;

create function public.cafe_order_update(order_id uuid,action text,reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.orders; c uuid; o uuid; s public.loyalty_sales; receipt_id uuid; rule uuid;
begin
 select organisation_id,outlet_id into c,o from public.orders where id=order_id;
 if not found then raise exception 'Order unavailable.'; end if;
 perform cafe_private.assert_access(c,o,false);
 select * into v from public.orders where organisation_id=c and id=order_id for update;
 if action='cancel' then
  if v.payment_status='paid' then raise exception 'Paid orders need a POS correction before cancelling.'; end if;
  if v.status='cancelled' then return cafe_private.order_json(v); end if;
  if coalesce(length(btrim(reason)),0) not between 1 and 240 then raise exception 'Record a short cancellation reason.'; end if;
  update public.orders set status='cancelled',cancelled_reason=btrim(reason),cancelled_by=auth.uid(),cancelled_at=now(),updated_at=now()
   where organisation_id=c and id=v.id returning * into v;
  perform cafe_private.log_event(c,'order_cancelled',v.id,o,null,jsonb_build_object('order_number',v.order_number,'reason',v.cancelled_reason));
  return cafe_private.order_json(v);
 elsif action='mark_paid' then
  if v.status='cancelled' then raise exception 'This order was cancelled.'; end if;
  if v.payment_status='paid' then return cafe_private.order_json(v); end if;
  select rule_id into rule from public.organisations where id=c and active and ready;
  if not found or rule is null then raise exception 'Activate loyalty before taking payment.'; end if;
  insert into public.loyalty_receipts(organisation_id,outlet_id,number) values(c,o,'WEB-'||v.order_number)
   on conflict do nothing returning id into receipt_id;
  if receipt_id is null then raise exception 'This order receipt already exists.'; end if;
  s:=cafe_private.write_sale(c,o,v.customer_id,gen_random_uuid(),receipt_id,v.total_paise,rule,null);
  update public.orders set payment_status='paid',paid_by=auth.uid(),paid_at=now(),loyalty_sale_id=s.id,updated_at=now()
   where organisation_id=c and id=v.id returning * into v;
  perform cafe_private.log_event(c,'order_paid',v.id,o,null,jsonb_build_object('order_number',v.order_number,'sale',s.id,'earned',s.earned_points));
  return cafe_private.order_json(v);
 elsif action in ('start_preparing','mark_ready','mark_served') then
  if v.status='cancelled' then raise exception 'This order was cancelled.'; end if;
  if action='start_preparing' then
   if v.status<>'received' then raise exception 'Update the order from its current status.'; end if;
   update public.orders set status='preparing',updated_at=now() where organisation_id=c and id=v.id returning * into v;
   perform cafe_private.log_event(c,'order_preparing',v.id,o,null,jsonb_build_object('order_number',v.order_number));
  elsif action='mark_ready' then
   if v.status<>'preparing' then raise exception 'Update the order from its current status.'; end if;
   update public.orders set status='ready',updated_at=now() where organisation_id=c and id=v.id returning * into v;
   perform cafe_private.log_event(c,'order_ready',v.id,o,null,jsonb_build_object('order_number',v.order_number));
  else
   if v.status<>'ready' then raise exception 'Update the order from its current status.'; end if;
   update public.orders set status='served',updated_at=now() where organisation_id=c and id=v.id returning * into v;
   perform cafe_private.log_event(c,'order_served',v.id,o,null,jsonb_build_object('order_number',v.order_number));
  end if;
  return cafe_private.order_json(v);
 else raise exception 'Unknown order action.'; end if;
end $$;

do $grant$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in (
  'cafe_menu','cafe_menu_manage','cafe_tables','cafe_manage_table','cafe_order_table','cafe_order_place',
  'cafe_order_context','cafe_staff_order_create','cafe_orders','cafe_order_update'
 ) loop
  execute format('revoke execute on function %s from public,anon',f);
  execute format('grant execute on function %s to authenticated',f);
 end loop;
end $grant$;
revoke execute on all functions in schema cafe_private from public,anon,authenticated;
