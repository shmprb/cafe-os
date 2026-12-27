-- Repairs to table orders, receipt numbers, customer data requests and yearly offers.

-- Receipts. The number is shown as it was entered; the key decides whether two entries are the same bill.
create function cafe_private.receipt_key(printed text) returns text language sql immutable set search_path='' as $$
 select btrim(regexp_replace(regexp_replace(regexp_replace(
  normalize(upper(normalize(regexp_replace(printed,
   '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFFB\U000E0000-\U000E0FFF]+','','g'),NFKC)),NFKC),
  '[\u058A\u05BE\u1400\u1806\u2010-\u2015\u2043\u2053\u2212\u2E17\u2E1A\u2E3A\u2E3B\u2E40\u301C\u3030\u30A0]','-','g'),
  '[\u2044\u2215\u29F8]','/','g'),
  '[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+',' ','g'))
$$;
alter table public.loyalty_receipts
 drop constraint loyalty_receipts_organisation_id_outlet_id_number_series_ke_key,
 add column number_key text not null generated always as (cafe_private.receipt_key(number)) stored,
 add column repeat_no integer not null default 0;
comment on column public.loyalty_receipts.repeat_no is 'Always 0 for a new receipt. Look-alikes accepted before number_key existed keep their rows as 1, 2 and so on.';
update public.loyalty_receipts r set number=o.order_number
from public.orders o join public.loyalty_sales s on s.organisation_id=o.organisation_id and s.id=o.loyalty_sale_id
where r.id=s.receipt_id and r.number='WEB-'||o.order_number;
update public.loyalty_sales s set receipt=o.order_number
from public.orders o join public.loyalty_sales first_sale on first_sale.organisation_id=o.organisation_id and first_sale.id=o.loyalty_sale_id
where s.receipt_id=first_sale.receipt_id and s.receipt='WEB-'||o.order_number;
update public.loyalty_receipts r set repeat_no=d.n from (
 select k.id,row_number() over(partition by k.organisation_id,k.outlet_id,k.number_key,k.series_key,k.day_key order by s.recorded_at,k.id)-1 n
 from public.loyalty_receipts k left join public.loyalty_sales s on s.receipt_id=k.id and s.previous_id is null) d
where d.id=r.id and d.n>0;
alter table public.loyalty_receipts
 add constraint one_receipt_per_number unique(organisation_id,outlet_id,number_key,series_key,day_key,repeat_no),
 add constraint receipt_key_length check(length(number_key) between 1 and 64) not valid;

-- Work staff still have to finish. The queue, the customer limit and closing an outlet all read this column.
alter table public.orders add column unsettled boolean not null
 generated always as (status<>'cancelled' and not (status='served' and payment_status='paid')) stored;
create index unsettled_orders on public.orders(organisation_id,outlet_id,created_at desc) where unsettled;
create index finished_orders on public.orders(organisation_id,outlet_id,updated_at desc) where not unsettled;

create index orders_by_customer on public.orders(organisation_id,customer_id,created_at desc);
create index sales_by_receipt on public.loyalty_sales(receipt_id);
create index portal_links_by_user on cafe_private.customer_portal_links(user_id);
create index consent_by_customer on cafe_private.customer_consent_events(organisation_id,customer_id);
create index cases_by_customer on cafe_private.privacy_requests(organisation_id,customer_id);
create index selections_by_customer on cafe_private.selections(organisation_id,customer_id);
create index claims_by_customer on cafe_private.reward_requests(organisation_id,customer_id);
create index permissions_by_customer on cafe_private.permissions(org,person);

create or replace function public.cafe_record_loyalty_sale(c uuid,o uuid,customer uuid,req uuid,receipt_no text,amount bigint,rule uuid,claim uuid default null,series text default null,business_day date default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare key_id uuid; payload jsonb; result_id uuid; s public.loyalty_sales; mode text; d text:=''; seq text:='';
 label text:=upper(btrim(receipt_no)); key text:=cafe_private.receipt_key(receipt_no); order_payment text;
begin
 perform cafe_private.lock_cafe(c,o);
 select numbering into mode from public.outlets where id=o;
 if mode='daily' then
  d:=business_day::text; seq:=cafe_private.receipt_key(series);
  if business_day is null or business_day>cafe_private.today() or seq is null or seq !~ '^[A-Z0-9_-]{1,20}$'
  then raise exception 'Check the printed date and till series.';end if;
 end if;
 if coalesce(length(key),0) not between 1 and 64 or length(label)>64 or label ~ '[[:cntrl:]]' or amount is null or amount not between 1 and 100000000
 then raise exception 'Check the receipt and eligible subtotal.';end if;
 payload:=jsonb_build_array('sale',o,customer,key,amount,rule,claim,seq,d);
 result_id:=cafe_private.retry(c,req,payload);
 if result_id is not null then select * into strict s from public.loyalty_sales where id=result_id;
 else
  -- An order number is the same bill at every outlet and on every day, so it is settled in one place only.
  select x.payment_status into order_payment from public.orders x where x.organisation_id=c and x.order_number=key and x.status<>'cancelled';
  if order_payment='paid' then raise exception 'DUPLICATE_RECEIPT';
  elsif order_payment='unpaid' then raise exception 'This is the number of an open order. Mark it paid in Orders instead.';end if;
  perform cafe_private.lock_account(c,customer);
  if claim is null then
   perform cafe_private.selected(c,o,customer);
   if not exists(select from public.organisations where id=c and rule_id=rule) then raise exception 'QUOTE_CHANGED';end if;
  end if;
  insert into public.loyalty_receipts(organisation_id,outlet_id,number,series_key,day_key) values(c,o,label,seq,d) on conflict do nothing returning id into key_id;
  if not found then raise exception 'DUPLICATE_RECEIPT';end if;
  s:=cafe_private.write_sale(c,o,customer,req,key_id,amount,rule,claim);
  insert into cafe_private.operation_requests values(c,req,auth.uid(),payload,s.id);
 end if;
 return cafe_private.sale_view(s,'receipt');
end $$;

create or replace function public.cafe_history(c uuid,o uuid default null,start_day date default null,end_day date default null,search text default null,
 filter_status text default null,customer uuid default null,sale uuid default null,page_no integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,false); who text; wanted text:=nullif(cafe_private.receipt_key(search),'');
begin
 select role into who from public.organisation_memberships where organisation_id=c and user_id=u;
 return coalesce((select jsonb_agg(cafe_private.sale_view(t.s,who)) from (
 select s from public.loyalty_sales s left join public.loyalty_reversals r on r.sale_id=s.id left join public.loyalty_sales n on n.previous_id=s.id
 where s.organisation_id=c and (o is null or s.outlet_id=o) and (customer is null or s.customer_id=customer) and (sale is null or s.id=sale)
 and (who='owner' or (s.actor_id=u and exists(select from public.outlet_assignments a join public.outlets v on v.id=a.outlet_id
 where a.organisation_id=c and a.user_id=u and a.outlet_id=s.outlet_id and v.active)))
 and (start_day is null or s.recorded_at>=start_day::timestamp at time zone 'Asia/Kolkata')
 and (end_day is null or s.recorded_at<(end_day+1)::timestamp at time zone 'Asia/Kolkata')
 and (wanted is null or exists(select from public.loyalty_receipts k where k.id=s.receipt_id
  and strpos(concat_ws('/',nullif(k.day_key,''),nullif(k.series_key,''),k.number_key),wanted)>0))
 and (coalesce(filter_status,'all')='all' or filter_status=case when n.id is not null then 'corrected' when r.id is not null then 'reversed' else 'completed' end)
 order by s.recorded_at desc,s.id limit 25 offset greatest(0,page_no)*25) t),'[]');
end $$;

-- A correction or reversal never edits the first sale. All sales for one bill share its receipt,
-- and at most one of them has not been reversed, so that one says where the points are now.
create or replace function cafe_private.order_json(o public.orders) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
  'id',o.id,'number',o.order_number,'channel',o.channel,'status',o.status,'payment',o.payment_status,
  'total',o.total_paise,'note',o.note,'at',o.created_at,'outlet',g.name,'outlet_id',o.outlet_id,
  'table',(select t.label from public.dining_tables t where t.organisation_id=o.organisation_id and t.id=o.table_id),
  'table_id',o.table_id,'customer',x.display_name,'customer_id',o.customer_id,
  'earned',case when p.points='added' then p.standing else 0 end,'points',coalesce(p.points,'none'),
  'reason',o.cancelled_reason,
  'items',coalesce((select jsonb_agg(jsonb_build_object('name',i.name,'price',i.price_paise,'quantity',i.quantity,'line_total',i.line_total) order by i.id)
    from public.order_items i where i.organisation_id=o.organisation_id and i.order_id=o.id),'[]'::jsonb)
 )
 from public.outlets g join public.customers x on x.organisation_id=o.organisation_id and x.id=o.customer_id
 left join lateral (select now_held.earned_points standing,
   case when s.earned_points=0 then 'none' when now_held.id is null then 'reversed' when now_held.customer_id=o.customer_id then 'added' else 'moved' end points
  from public.loyalty_sales s left join public.loyalty_sales now_held on now_held.receipt_id=s.receipt_id
   and not exists(select from public.loyalty_reversals r where r.organisation_id=now_held.organisation_id and r.sale_id=now_held.id)
  where s.organisation_id=o.organisation_id and s.id=o.loyalty_sale_id) p on true
 where g.organisation_id=o.organisation_id and g.id=o.outlet_id
$$;

drop function public.cafe_order_place(text,jsonb,text);
drop function public.cafe_staff_order_create(uuid,uuid,uuid,uuid,jsonb,text);
drop function cafe_private.place_order(uuid,uuid,uuid,uuid,text,jsonb,text);
create function cafe_private.place_order(c uuid,o uuid,tbl uuid,k uuid,channel text,items jsonb,note text,req uuid) returns public.orders
language plpgsql security definer set search_path='' as $$
declare v public.orders; e jsonb; mi public.menu_items; wanted jsonb:='{}'; names text[]:='{}'; prices bigint[]:='{}'; qtys int[]:='{}'; ids uuid[]:='{}';
 total bigint:=0; clean_note text:=btrim(coalesce(note,'')); payload jsonb; saved uuid; item text; qty int;
begin
 if items is null or jsonb_typeof(items)<>'array' or jsonb_array_length(items) not between 1 and 30 then raise exception 'Add at least one menu item.'; end if;
 if length(clean_note)>240 then raise exception 'Keep the order note under 240 characters.'; end if;
 for e in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(e)<>'object' or (e->>'id') is null or (e->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or (e->>'quantity') is null or (e->>'quantity') !~ '^[0-9]{1,2}$' then raise exception 'Check the order items and quantities.'; end if;
  if (e->>'quantity')::int not between 1 and 20 then raise exception 'Check the order items and quantities.'; end if;
  if wanted ? lower(e->>'id') then raise exception 'Each menu item can appear once in an order.'; end if;
  wanted:=wanted||jsonb_build_object(lower(e->>'id'),(e->>'quantity')::int);
 end loop;
 perform 1 from public.organisations where id=c for share;
 -- The note may name a person. Keep only its fingerprint here so that erasing the order erases the words.
 payload:=jsonb_build_array('order',channel,o,tbl,k,wanted,encode(sha256(convert_to(clean_note,'UTF8')),'hex'));
 saved:=cafe_private.retry(c,req,payload);
 if saved is not null then select * into strict v from public.orders where organisation_id=c and id=saved; return v; end if;
 -- Holding the outlet row means it cannot close between this check and the new order.
 perform 1 from public.outlets g where g.organisation_id=c and g.id=o and g.active for share;
 if not found or not exists(select from public.organisations where id=c and active and ready) then
  raise exception '%',case channel when 'qr' then 'This table is not taking orders right now.' else 'Activate loyalty before taking orders.' end;
 end if;
 if (channel='qr' or tbl is not null) and not exists(select from public.dining_tables d where d.organisation_id=c and d.outlet_id=o and d.id=tbl and d.active) then
  raise exception '%',case channel when 'qr' then 'This table QR is unavailable.' else 'Choose an active table.' end;
 end if;
 perform cafe_private.lock_account(c,k);
 if channel='qr' and (select count(*) from public.orders x where x.organisation_id=c and x.customer_id=k and x.unsettled)>=10 then
  raise exception 'You already have 10 open orders here. Ask staff to help with the next one.';
 end if;
 for item,qty in select w.key,w.value::int from jsonb_each_text(wanted) w loop
  select * into mi from public.menu_items m where m.organisation_id=c and m.id=item::uuid and m.active;
  if not found then raise exception 'That menu item is unavailable.'; end if;
  ids:=array_append(ids,mi.id); names:=array_append(names,mi.name); prices:=array_append(prices,mi.price_paise); qtys:=array_append(qtys,qty);
  total:=total+mi.price_paise*qty;
 end loop;
 if total not between 1 and 100000000 then raise exception 'Check the order total.'; end if;
 insert into public.orders(organisation_id,outlet_id,table_id,customer_id,order_number,channel,created_by,note,total_paise)
 values(c,o,tbl,k,'ORD-'||lpad(nextval('cafe_private.order_number_seq')::text,6,'0'),channel,auth.uid(),clean_note,total) returning * into v;
 insert into public.order_items(organisation_id,order_id,menu_item_id,name,price_paise,quantity,line_total)
 select c,v.id,l.id,l.name,l.price,l.qty,l.price*l.qty from unnest(ids,names,prices,qtys) l(id,name,price,qty);
 insert into cafe_private.operation_requests values(c,req,auth.uid(),payload,v.id);
 perform cafe_private.log_event(c,'order_placed',v.id,o,req,jsonb_build_object('order_number',v.order_number,'channel',channel,'table',tbl));
 return v;
end $$;

create function public.cafe_order_place(p_token text,p_items jsonb,p_note text default null,p_req uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t public.dining_tables; v public.orders;
begin
 select * into t from public.dining_tables where token=p_token;
 if not found then raise exception 'This table QR is unavailable.'; end if;
 v:=cafe_private.place_order(t.organisation_id,t.outlet_id,t.id,cafe_private.me(t.organisation_id),'qr',p_items,p_note,p_req);
 return cafe_private.order_json(v);
end $$;

create function public.cafe_staff_order_create(c uuid,o uuid,table_id uuid,customer uuid,items jsonb,note text default null,req uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.orders;
begin
 if o is null then raise exception 'Select an active outlet.'; end if;
 perform cafe_private.assert_access(c,o,false);
 v:=cafe_private.place_order(c,o,table_id,customer,'staff',items,note,req);
 return cafe_private.order_json(v);
end $$;

create or replace function public.cafe_orders(c uuid,o uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform cafe_private.assert_access(c,o,false);
 return (select coalesce(jsonb_agg(cafe_private.order_json(q.ord) order by (q.ord).created_at desc,(q.ord).id),'[]'::jsonb) from (
  select ord from public.orders ord where ord.organisation_id=c and ord.outlet_id=o and ord.unsettled
  union all
  (select ord from public.orders ord where ord.organisation_id=c and ord.outlet_id=o and not ord.unsettled order by ord.updated_at desc limit 30)) q);
end $$;

create or replace function public.cafe_order_update(order_id uuid,action text,reason text default null) returns jsonb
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
  insert into public.loyalty_receipts(organisation_id,outlet_id,number) values(c,o,v.order_number)
   on conflict do nothing returning id into receipt_id;
  if receipt_id is null then raise exception 'DUPLICATE_RECEIPT'; end if;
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

create or replace function cafe_private.guard_outlet() returns trigger language plpgsql set search_path='' as $$
declare n bigint;
begin
 if old.active and not new.active then
  if exists(select from cafe_private.reward_requests where outlet_id=new.id and status='approved') then raise exception 'Settle approved rewards before disabling the outlet.'; end if;
  select count(*) into n from public.orders where organisation_id=new.organisation_id and outlet_id=new.id and unsettled;
  if n>0 then raise exception '% still open at this outlet. In Orders, finish and mark each one paid, or cancel it. Then close the outlet.',case n when 1 then '1 order is' else n||' orders are' end; end if;
 end if;
 return new;
end $$;

-- Everything that lets the restaurant recognise or reach the customer. Leaving and erasure both use this.
-- The kitchen may still need the note on an open order, so that one goes when the owner closes the case.
create function cafe_private.forget_customer(c uuid,k uuid,open_orders boolean) returns void language plpgsql set search_path='' as $$
begin
 update public.customers set active=false where organisation_id=c and id=k;
 update cafe_private.reward_requests set status='cancelled' where organisation_id=c and customer_id=k and status='requested';
 delete from cafe_private.customer_portal_links where organisation_id=c and customer_id=k;
 delete from cafe_private.customer_portal_invites where organisation_id=c and customer_id=k;
 delete from cafe_private.customer_contacts where organisation_id=c and customer_id=k;
 delete from cafe_private.selections where organisation_id=c and customer_id=k;
 update public.cafe_audit_events e set details=e.details-'reason' from public.orders x
  where x.organisation_id=c and x.customer_id=k and e.organisation_id=c and e.subject_id=x.id and e.details ? 'reason';
 update public.orders set note='',cancelled_reason=null where organisation_id=c and customer_id=k and (open_orders or not unsettled) and (note<>'' or cancelled_reason is not null);
end $$;
create or replace function public.cafe_privacy(c uuid,op text) returns uuid language plpgsql security definer set search_path='' as $$
declare k uuid:=cafe_private.me(c); r uuid;
begin
 perform cafe_private.lock_account(c,k);
 if op='withdraw' and exists(select from cafe_private.reward_requests where organisation_id=c and customer_id=k and status='approved') then raise exception 'Settle the approved reward before leaving.';end if;
 insert into cafe_private.privacy_requests(organisation_id,customer_id,kind) values(c,k,op)
 on conflict(organisation_id,customer_id,kind) where closed_at is null do nothing returning id into r;
 if r is null then raise exception 'A request is already open.';end if;
 if op='withdraw' then
  insert into cafe_private.customer_consent_events(organisation_id,customer_id,actor,action) values(c,k,auth.uid(),'withdraw');
  perform cafe_private.forget_customer(c,k,false);
 end if;
 perform cafe_private.log_event(c,'privacy_'||op,r);return r;
end $$;
create or replace function public.cafe_close_case(c uuid,case_id uuid,reason text,corrected_name text default null) returns void language plpgsql security definer set search_path='' as $$
declare r cafe_private.privacy_requests; u uuid:=cafe_private.assert_access(c,null,true);
begin
 select * into r from cafe_private.privacy_requests where organisation_id=c and id=case_id and closed_at is null for update;
 if not found or coalesce(length(btrim(reason)),0) not between 1 and 240 then raise exception 'Check the open case and give a resolution.';end if;
 perform 1 from public.loyalty_accounts where organisation_id=c and customer_id=r.customer_id for update;
 if r.kind in ('erasure','withdraw') then
  if exists(select from cafe_private.reward_requests where customer_id=r.customer_id and status='approved') then raise exception 'Resolve approved rewards first.';end if;
  perform cafe_private.forget_customer(c,r.customer_id,true);
  update public.customers set display_name='Former customer' where organisation_id=c and id=r.customer_id;
 elsif r.kind='correction' then
  if coalesce(length(btrim(corrected_name)),0) not between 1 and 100 then raise exception 'Enter the corrected name.';end if;
  update public.customers set display_name=btrim(corrected_name) where id=r.customer_id and active;
 end if;
 update cafe_private.privacy_requests set closed_by=u,closed_at=now(),resolution=btrim(reason) where id=case_id;
 perform cafe_private.log_event(c,'privacy_resolved',case_id);
end $$;

-- supabase/tests/ship_repairs.sql lists every table that leads back to a customer. Add new ones there and here.
create or replace function public.cafe_export(c uuid,customer uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform cafe_private.assert_access(c,null,true);
 if not exists(select from public.customers where organisation_id=c and id=customer) then raise exception 'Customer unavailable.';end if;
 perform cafe_private.log_event(c,'customer_export',customer);
 return jsonb_build_object('customer',cafe_private.person(c,customer),'phone',(select phone from cafe_private.customer_contacts where organisation_id=c and customer_id=customer),
 'registration',(select jsonb_build_object('name',x.display_name,'at',x.created_at,'outlet',g.name,'active',x.active)
  from public.customers x join public.outlets g on g.organisation_id=c and g.id=x.registration_outlet_id where x.organisation_id=c and x.id=customer),
 'portal',(select jsonb_build_object('email',u.email,'linked',l.linked_at) from cafe_private.customer_portal_links l left join auth.users u on u.id=l.user_id where l.organisation_id=c and l.customer_id=customer),
 'portal_invitation',(select jsonb_build_object('email',i.email,'expires',i.expires_at) from cafe_private.customer_portal_invites i where i.organisation_id=c and i.customer_id=customer),
 'consent',(select jsonb_agg(jsonb_build_object('at',occurred_at,'action',action,'notice',notice_version)) from cafe_private.customer_consent_events where organisation_id=c and customer_id=customer),
 'transactions',(select coalesce(jsonb_agg(cafe_private.sale_view(s,'customer') order by recorded_at),'[]') from public.loyalty_sales s where organisation_id=c and customer_id=customer),
 'points',(select coalesce(jsonb_agg(jsonb_build_object('at',l.recorded_at,'event',l.event,'change',l.delta,'usable_from',l.available_on,'transaction',l.sale_id) order by l.recorded_at,l.id),'[]')
  from public.loyalty_ledger l where l.organisation_id=c and l.customer_id=customer),
 'reward_requests',(select coalesce(jsonb_agg(cafe_private.claim_view(q) order by q.created_at),'[]') from cafe_private.reward_requests q where q.organisation_id=c and q.customer_id=customer),
 'orders',(select coalesce(jsonb_agg(cafe_private.order_json(x) order by x.created_at),'[]') from public.orders x where x.organisation_id=c and x.customer_id=customer),
 'preferences',(select jsonb_build_object('sms',m.sms,'whatsapp',m.whatsapp,'birthday',to_char(m.birthday,'MM-DD'),'anniversary',to_char(m.anniversary,'MM-DD'),'friend_link',m.invite)
  from cafe_private.members m where m.org=c and m.person=customer),
 'message_choices',(select coalesce(jsonb_agg(jsonb_build_object('at',p.changed,'sms',p.sms,'whatsapp',p.whatsapp,'notice',p.notice) order by p.changed),'[]') from cafe_private.permissions p where p.org=c and p.person=customer),
 'feedback',(select coalesce(jsonb_agg(jsonb_build_object('at',f.written,'stars',f.stars,'note',f.note) order by f.written),'[]') from cafe_private.ratings f where f.org=c and f.person=customer),
 -- The other person in a referral is a different customer, so only this customer's side is given.
 'referrals',(select coalesce(jsonb_agg(jsonb_build_object('at',f.joined,'side',case when f.person=customer then 'invited' else 'inviter' end,'reward',f.reward) order by f.joined),'[]')
  from cafe_private.referrals f where f.org=c and customer in (f.person,f.sponsor)),
 'offers',(select coalesce(jsonb_agg(jsonb_build_object('at',d.issued,'title',coalesce(q.title,'Friend reward'),'message',q.body,'channel',coalesce(q.channel,'portal'),'gift',d.gift,
   'code',case when d.gift<>'' then d.code end,'status',d.status,'used',d.used) order by d.issued,d.id),'[]')
  from cafe_private.deliveries d left join cafe_private.campaigns q on q.org=c and q.id=d.campaign where d.org=c and d.person=customer),
 'privacy_requests',(select coalesce(jsonb_agg(jsonb_build_object('at',r.created_at,'kind',r.kind,'closed',r.closed_at,'outcome',r.resolution) order by r.created_at),'[]')
  from cafe_private.privacy_requests r where r.organisation_id=c and r.customer_id=customer));
end $$;

-- Adding whole years lets the calendar decide: 29 February lands on 28 February in ordinary years.
create function cafe_private.falls_on(yearly date,day date) returns boolean language sql immutable set search_path='' as $$
 select yearly+make_interval(years=>extract(year from day)::int-extract(year from yearly)::int)=day
$$;
create or replace view cafe_private.audience as
select l.organisation_id org,l.customer_id person,l.linked_at,coalesce(m.sms,false) sms,coalesce(m.whatsapp,false) whatsapp,
 s.visits,s.last_visit,
 array_remove(array['all',
 case when l.linked_at>now()-interval '24 hours' then 'welcome' end,
 case when s.visits=1 then 'first' end,
 case when s.visits>=2 then 'repeat' end,
 case when s.last_visit<=now()-interval '30 days' then 'inactive' end,
 case when cafe_private.falls_on(m.birthday,cafe_private.today()) then 'birthday' end,
 case when cafe_private.falls_on(m.anniversary,cafe_private.today()) then 'anniversary' end],null) segments
from cafe_private.customer_portal_links l
join public.customers x on x.id=l.customer_id and x.active
join public.organisations g on g.id=l.organisation_id and g.active
left join cafe_private.members m on m.org=l.organisation_id and m.person=l.customer_id
cross join lateral (select count(*) visits,max(t.recorded_at) last_visit from public.loyalty_sales t
 where t.organisation_id=l.organisation_id and t.customer_id=l.customer_id
 and not exists(select from public.loyalty_reversals r where r.sale_id=t.id and r.organisation_id=t.organisation_id)) s;
revoke all on cafe_private.audience from public,anon,authenticated;

revoke execute on function public.cafe_order_place(text,jsonb,text,uuid),public.cafe_staff_order_create(uuid,uuid,uuid,uuid,jsonb,text,uuid) from public,anon;
grant execute on function public.cafe_order_place(text,jsonb,text,uuid),public.cafe_staff_order_create(uuid,uuid,uuid,uuid,jsonb,text,uuid) to authenticated;
revoke execute on all functions in schema cafe_private from public,anon,authenticated;
