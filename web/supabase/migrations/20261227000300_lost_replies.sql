-- A person whose connection dropped presses again. A code that already worked for them gives the same
-- answer instead of telling them it is wrong. Anyone else is refused as before.
alter table cafe_private.customer_portal_invites add column used_by uuid references auth.users(id) on delete cascade;
create index portal_invites_by_user on cafe_private.customer_portal_invites(used_by);

create or replace function cafe_private.new_link(c uuid,k uuid,address text) returns text language plpgsql set search_path='' as $$
declare token text:=replace(gen_random_uuid()::text,'-','');
begin
 address:=lower(btrim(address));
 if address is null or address !~ '^[^ @]+@[^ @]+\.[^ @]+$' or length(address)>254 then raise exception 'Check the email address.';end if;
 if not exists(select from public.customers where organisation_id=c and id=k and active) then raise exception 'Customer unavailable.';end if;
 insert into cafe_private.customer_portal_invites(token_hash,organisation_id,customer_id,email,issuer)
 values(sha256(convert_to(token,'UTF8')),c,k,address,auth.uid()) on conflict(organisation_id,customer_id) do update
 set token_hash=excluded.token_hash,email=excluded.email,issuer=excluded.issuer,expires_at=excluded.expires_at,used_by=null;
 perform cafe_private.log_event(c,'portal_invited',k);
 return token;
end $$;

create or replace function public.cafe_link_customer(code text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.verified_actor(); i cafe_private.customer_portal_invites; linked boolean;
begin
 select * into i from cafe_private.customer_portal_invites where token_hash=sha256(convert_to(btrim(code),'UTF8')) for update;
 if not found or now()>=i.expires_at or i.email is distinct from (select lower(email) from auth.users where id=u)
 or not exists(select from public.customers where id=i.customer_id and active)
 then raise exception 'This invitation is unavailable for your email.';end if;
 -- Also true for a new code when the link it was meant to repair turns out to stand.
 linked:=exists(select from cafe_private.customer_portal_links where organisation_id=i.organisation_id and customer_id=i.customer_id and user_id=u);
 if i.used_by is not null and not linked then raise exception 'This invitation is unavailable for your email.';end if;
 update cafe_private.customer_portal_invites set used_by=u where token_hash=i.token_hash;
 if linked then return i.organisation_id; end if;
 insert into cafe_private.customer_portal_links(organisation_id,customer_id,user_id) values(i.organisation_id,i.customer_id,u);
 perform cafe_private.log_event(i.organisation_id,'portal_linked',i.customer_id);
 return i.organisation_id;
end $$;

create or replace function public.cafe_open_workspace(code text,cafe_name text,outlet_name text,mode text,rate integer) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.verified_actor(); i cafe_private.owner_invites; c uuid;
begin
 perform cafe_private.mfa();
 select * into i from cafe_private.owner_invites where token_hash=sha256(convert_to(code,'UTF8')) for update;
 if i.used_by=u then select organisation_id into c from public.organisation_memberships where user_id=u and role='owner' and active; end if;
 if c is not null then return c; end if;
 if i.id is null or i.used_by is not null or i.expires_at<=now() or i.revoked_at is not null
 or i.email is distinct from (select lower(email) from auth.users where id=u) then raise exception 'Invitation unavailable for this account.'; end if;
 c:=cafe_private.cafe_open_workspace(cafe_name,outlet_name);
 update public.outlets set numbering=mode where organisation_id=c;
 update public.organisations set points_per_hundred=rate where id=c;
 update cafe_private.owner_invites set used_by=u where id=i.id;
 return c;
end $$;

-- Joining at an outlet that is closed used to fail with advice nobody could follow. The refusal now says who can fix it.
-- It sits beside the invitation itself, so every way of joining meets it.
create function cafe_private.guard_joining() returns trigger language plpgsql set search_path='' as $$
begin
 if new.accepted_by is not null and old.accepted_by is null
 and not exists(select from public.outlets where organisation_id=new.organisation_id and id=new.outlet_id and active) then
  raise exception 'This outlet is closed right now. Ask the owner to open it or send you a new invitation.';
 end if;
 return new;
end $$;
revoke all on function cafe_private.guard_joining() from public,anon,authenticated;
create trigger guard_joining before update on cafe_private.staff_invites for each row execute function cafe_private.guard_joining();

-- Seeing an order you placed is separate from being able to place another. A guest keeps seeing what is still open after
-- the table or the outlet stops taking orders; everyone else is told the table is unavailable, as before.
create or replace function public.cafe_order_table(p_token text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t public.dining_tables; c uuid; k uuid; u uuid; taking boolean; found_orders jsonb;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{32}$' then raise exception 'This table QR is unavailable.'; end if;
 select * into t from public.dining_tables where token=p_token;
 if not found then raise exception 'This table QR is unavailable.'; end if;
 c:=t.organisation_id;
 taking:=t.active and exists(select from public.outlets o join public.organisations g on g.id=o.organisation_id
  where o.organisation_id=c and o.id=t.outlet_id and o.active and g.active and g.ready);
 if taking then k:=cafe_private.me(c);
 else
  u:=cafe_private.verified_actor();
  select l.customer_id into k from cafe_private.customer_portal_links l join public.customers x on x.organisation_id=l.organisation_id and x.id=l.customer_id
   where l.organisation_id=c and l.user_id=u and x.active and exists(select from public.orders o
    where o.organisation_id=c and o.table_id=t.id and o.customer_id=l.customer_id and o.unsettled and o.created_at>now()-interval '6 hours');
  if k is null and not t.active then raise exception 'This table QR is unavailable.'; end if;
  if k is null then raise exception 'This table is not taking orders right now.'; end if;
 end if;
 select coalesce(jsonb_agg(cafe_private.order_json(o) order by o.created_at desc),'[]'::jsonb) into found_orders from public.orders o
  where o.organisation_id=c and o.outlet_id=t.outlet_id and o.table_id=t.id and o.customer_id=k
   and o.created_at>now()-interval '6 hours' and o.status<>'cancelled';
 return jsonb_build_object(
  'cafe',(select jsonb_build_object('id',id,'name',name) from public.organisations where id=c),
  'outlet',(select jsonb_build_object('id',id,'name',name) from public.outlets where organisation_id=c and id=t.outlet_id),
  'table',jsonb_build_object('id',t.id,'label',t.label),
  'customer',(select jsonb_build_object('id',x.id,'name',x.display_name) from public.customers x where x.organisation_id=c and x.id=k),
  'taking',taking,'menu',case when taking then cafe_private.menu_catalog(c,false) else '[]'::jsonb end,'orders',found_orders);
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
  if not exists(select from public.customers where organisation_id=c and id=v.customer_id and active) then
   -- The guest has left the programme. The bill is still settled, but a closed account earns nothing.
   update public.orders set payment_status='paid',paid_by=auth.uid(),paid_at=now(),updated_at=now()
    where organisation_id=c and id=v.id returning * into v;
   perform cafe_private.log_event(c,'order_paid',v.id,o,null,jsonb_build_object('order_number',v.order_number,'earned',0));
   return cafe_private.order_json(v);
  end if;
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
