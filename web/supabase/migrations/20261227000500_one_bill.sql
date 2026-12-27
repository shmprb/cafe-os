-- One bill, one sale. A till prints its own number, so the database cannot tell by itself that a bill entered in Checkout
-- is a table order that was, or later will be, marked as paid in Orders. Both used to earn. Now whoever records the second
-- of the two says whether they are the same bill, and nothing is saved until they do. An order may be paid by a bill from
-- the till, and one bill may pay several orders.
alter table public.orders add column other_bills uuid[] not null default '{}';
comment on column public.orders.other_bills is 'Receipts that staff said are not for this order, so that they are asked once.';
create index orders_by_sale on public.orders(organisation_id,loyalty_sale_id) where loyalty_sale_id is not null;

-- Orders of this customer that a bill from the till may be for: every unpaid one, and the ones paid in Orders under their
-- own number within a day of the bill, as long as their points still stand with this customer.
create function cafe_private.bill_orders(c uuid,o uuid,k uuid,at timestamptz) returns table(id uuid,counted boolean) language sql stable set search_path='' as $$
 select x.id,false from public.orders x
  where x.organisation_id=c and x.outlet_id=o and x.customer_id=k and x.payment_status='unpaid' and x.status<>'cancelled'
 union
 select x.id,true from public.loyalty_sales s join public.loyalty_receipts r on r.id=s.receipt_id
  join public.orders own on own.organisation_id=c and own.order_number=r.number_key
  join public.loyalty_sales root on root.receipt_id=s.receipt_id
  join public.orders x on x.organisation_id=c and x.loyalty_sale_id=root.id
  where s.organisation_id=c and s.customer_id=k and s.outlet_id=o and x.paid_at between at-interval '1 day' and at+interval '1 day'
   and not exists(select from public.loyalty_reversals v where v.organisation_id=c and v.sale_id=s.id)
$$;

-- Bills from the till that may already hold this order: recorded since it was placed, or up to an hour before for a guest who
-- pays first. A bill known to be for an earlier order is not asked about again. Sales that an order made itself never are.
create function cafe_private.order_bills(v public.orders) returns setof public.loyalty_sales language sql stable set search_path='' as $$
 select s.* from public.loyalty_sales s join public.loyalty_sales root on root.receipt_id=s.receipt_id and root.previous_id is null
  join public.loyalty_receipts r on r.id=s.receipt_id
 where v.payment_status='unpaid' and v.status<>'cancelled'
  and s.organisation_id=v.organisation_id and s.customer_id=v.customer_id and s.outlet_id=v.outlet_id
  and s.recorded_at>=v.created_at-interval '1 hour' and root.recorded_at>=v.created_at-interval '1 hour'
  and not s.receipt_id=any(v.other_bills)
  and not exists(select from public.loyalty_reversals x where x.organisation_id=v.organisation_id and x.sale_id=s.id)
  and not exists(select from public.orders own where own.organisation_id=v.organisation_id and own.order_number=r.number_key)
  and (root.recorded_at>=v.created_at or not exists(select from public.loyalty_sales p join public.orders x on x.organisation_id=p.organisation_id and x.loyalty_sale_id=p.id where p.receipt_id=s.receipt_id))
$$;

create function public.cafe_bill_orders(c uuid,o uuid,customer uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform cafe_private.assert_access(c,o,false);
 -- An owner finishing someone else's sale in Recovery has not looked the customer up.
 if not exists(select from public.organisation_memberships where organisation_id=c and user_id=auth.uid() and role='owner' and active) then
  perform cafe_private.selected(c,o,customer);
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'number',x.order_number,'at',x.created_at,'total',x.total_paise,'counted',q.counted,
  'table',(select t.label from public.dining_tables t where t.organisation_id=c and t.id=x.table_id),
  'earned',case when q.counted then (cafe_private.order_json(x)->>'earned')::int else 0 end) order by x.created_at desc,x.id),'[]'::jsonb)
  from cafe_private.bill_orders(c,o,customer,now()) q join public.orders x on x.organisation_id=c and x.id=q.id);
end $$;

create or replace function cafe_private.order_json(o orders)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $$
 select jsonb_build_object(
  'id',o.id,'number',o.order_number,'channel',o.channel,'status',o.status,'payment',o.payment_status,
  'total',o.total_paise,'note',o.note,'at',o.created_at,'outlet',g.name,'outlet_id',o.outlet_id,
  'table',(select t.label from public.dining_tables t where t.organisation_id=o.organisation_id and t.id=o.table_id),
  'table_id',o.table_id,'customer',x.display_name,'customer_id',o.customer_id,
  'earned',case when p.points='added' then p.standing else 0 end,'points',coalesce(p.points,'none'),
  'reason',o.cancelled_reason,'bill',p.bill,
  'bills',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'receipt',b.receipt,'amount',b.eligible_paise,'at',b.recorded_at,'earned',b.earned_points) order by b.recorded_at desc,b.id) from cafe_private.order_bills(o) b),'[]'::jsonb),
  'items',coalesce((select jsonb_agg(jsonb_build_object('name',i.name,'price',i.price_paise,'quantity',i.quantity,'line_total',i.line_total) order by i.id)
    from public.order_items i where i.organisation_id=o.organisation_id and i.order_id=o.id),'[]'::jsonb)
 )
 from public.outlets g join public.customers x on x.organisation_id=o.organisation_id and x.id=o.customer_id
 left join lateral (select now_held.earned_points standing,nullif(s.receipt,o.order_number) bill,
   case when s.earned_points=0 then 'none' when now_held.id is null then 'reversed' when now_held.customer_id=o.customer_id then 'added' else 'moved' end points
  from public.loyalty_sales s left join public.loyalty_sales now_held on now_held.receipt_id=s.receipt_id
   and not exists(select from public.loyalty_reversals r where r.organisation_id=now_held.organisation_id and r.sale_id=now_held.id)
  where s.organisation_id=o.organisation_id and s.id=o.loyalty_sale_id) p on true
 where g.organisation_id=o.organisation_id and g.id=o.outlet_id
$$;

drop function public.cafe_record_loyalty_sale(uuid,uuid,uuid,uuid,text,bigint,uuid,uuid,text,date);
create function public.cafe_record_loyalty_sale(c uuid, o uuid, customer uuid, req uuid, receipt_no text, amount bigint, rule uuid, claim uuid DEFAULT NULL::uuid, series text DEFAULT NULL::text, business_day date DEFAULT NULL::date, orders uuid[] DEFAULT NULL::uuid[], apart uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare key_id uuid; payload jsonb; result_id uuid; s public.loyalty_sales; mode text; d text:=''; seq text:='';
 label text:=upper(btrim(receipt_no)); key text:=cafe_private.receipt_key(receipt_no); order_payment text; ticked uuid[]:=coalesce(orders,'{}');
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
 if ticked<>'{}' then payload:=payload||jsonb_build_array(array(select distinct unnest(ticked) order by 1)); end if;
 result_id:=cafe_private.retry(c,req,payload);
 if result_id is not null then select * into strict s from public.loyalty_sales where id=result_id;
 else
  -- An order number is the same bill at every outlet and on every day, so it is settled in one place only.
  select x.payment_status into order_payment from public.orders x where x.organisation_id=c and x.order_number=key and x.status<>'cancelled' and x.id<>all(ticked);
  if order_payment='paid' then raise exception 'DUPLICATE_RECEIPT';
  elsif order_payment='unpaid' then raise exception 'This is the number of an open order. Mark it paid in Orders instead.';end if;
  perform cafe_private.lock_account(c,customer);
  if claim is null then
   perform cafe_private.selected(c,o,customer);
   if not exists(select from public.organisations where id=c and rule_id=rule) then raise exception 'QUOTE_CHANGED';end if;
  end if;
  perform 1 from public.orders x where x.organisation_id=c and x.id=any(ticked) order by x.id for update;
  -- Every order that may be on this bill has to be answered for, and only an unpaid one can be paid by it.
  if exists(select from cafe_private.bill_orders(c,o,customer,now()) q where q.id<>all(ticked||coalesce(apart,'{}')))
   or exists(select from unnest(ticked) t(id) where not exists(select from cafe_private.bill_orders(c,o,customer,now()) q where q.id=t.id and not q.counted))
  then raise exception 'CHECK_ORDERS'; end if;
  insert into public.loyalty_receipts(organisation_id,outlet_id,number,series_key,day_key) values(c,o,label,seq,d) on conflict do nothing returning id into key_id;
  if not found then raise exception 'DUPLICATE_RECEIPT';end if;
  s:=cafe_private.write_sale(c,o,customer,req,key_id,amount,rule,claim);
  update public.orders x set payment_status='paid',paid_by=auth.uid(),paid_at=now(),loyalty_sale_id=s.id,updated_at=now() where x.organisation_id=c and x.id=any(ticked);
  perform cafe_private.log_event(c,'order_paid',x.id,o,req,jsonb_build_object('order_number',x.order_number,'sale',s.id,'bill',s.receipt))
   from public.orders x where x.organisation_id=c and x.id=any(ticked) order by x.created_at,x.id;
  update public.orders x set other_bills=array_append(x.other_bills,key_id) where x.organisation_id=c and x.outlet_id=o and x.customer_id=customer and x.payment_status='unpaid' and x.id=any(apart);
  insert into cafe_private.operation_requests values(c,req,auth.uid(),payload,s.id);
 end if;
 return cafe_private.sale_view(s,'receipt');
end $$;

drop function public.cafe_order_update(uuid,text,text);
create function public.cafe_order_update(order_id uuid, action text, reason text DEFAULT NULL::text, bill uuid DEFAULT NULL::uuid, apart uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
  if not exists(select from public.customers where organisation_id=c and id=v.customer_id and active) then
   -- The guest has left the programme. The bill is still settled, but a closed account earns nothing.
   update public.orders set payment_status='paid',paid_by=auth.uid(),paid_at=now(),updated_at=now()
    where organisation_id=c and id=v.id returning * into v;
   perform cafe_private.log_event(c,'order_paid',v.id,o,null,jsonb_build_object('order_number',v.order_number,'earned',0));
   return cafe_private.order_json(v);
  end if;
  if bill is not null then
   select * into s from cafe_private.order_bills(v) b where b.id=bill;
   if not found then raise exception 'CHECK_BILLS'; end if;
   update public.orders set payment_status='paid',paid_by=auth.uid(),paid_at=now(),loyalty_sale_id=s.id,updated_at=now()
    where organisation_id=c and id=v.id returning * into v;
   perform cafe_private.log_event(c,'order_paid',v.id,o,null,jsonb_build_object('order_number',v.order_number,'sale',s.id,'bill',s.receipt));
   return cafe_private.order_json(v);
  elsif exists(select from cafe_private.order_bills(v) b where b.id<>all(coalesce(apart,'{}'))) then raise exception 'CHECK_BILLS'; end if;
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

revoke all on function cafe_private.bill_orders(uuid,uuid,uuid,timestamptz),cafe_private.order_bills(public.orders),public.cafe_bill_orders(uuid,uuid,uuid),
 public.cafe_record_loyalty_sale(uuid,uuid,uuid,uuid,text,bigint,uuid,uuid,text,date,uuid[],uuid[]),public.cafe_order_update(uuid,text,text,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.cafe_bill_orders(uuid,uuid,uuid),public.cafe_record_loyalty_sale(uuid,uuid,uuid,uuid,text,bigint,uuid,uuid,text,date,uuid[],uuid[]),
 public.cafe_order_update(uuid,text,text,uuid,uuid[]) to authenticated;
