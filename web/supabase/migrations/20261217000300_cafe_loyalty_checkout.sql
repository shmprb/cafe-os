create table cafe_private.customer_contacts (
  organisation_id uuid not null,
  customer_id uuid not null,
  phone text not null check (phone ~ '^\+91[6-9][0-9]{9}$'),
  primary key (organisation_id, customer_id),
  unique (organisation_id, phone),
  foreign key (organisation_id, customer_id) references public.customers(organisation_id, id)
);
alter table cafe_private.customer_contacts enable row level security;

create table cafe_private.customer_lookup_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  requests integer not null
);
alter table cafe_private.customer_lookup_limits enable row level security;

create table public.loyalty_sales (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null,
  outlet_id uuid not null,
  customer_id uuid not null,
  receipt text not null check (length(receipt) between 1 and 64),
  request_id uuid not null,
  eligible_paise bigint not null check (eligible_paise between 1 and 100000000),
  pos_paid_paise bigint not null check (pos_paid_paise between 0 and 100000000),
  points_per_hundred smallint not null check (points_per_hundred between 0 and 30),
  redeemed_points integer not null check (redeemed_points >= 0),
  earned_points integer not null check (earned_points >= 0),
  actor_id uuid not null,
  recorded_at timestamptz not null default now(),
  unique (organisation_id, id),
  unique (organisation_id, id, customer_id),
  unique (organisation_id, outlet_id, receipt),
  unique (organisation_id, request_id),
  check (redeemed_points::bigint * 100 <= eligible_paise),
  foreign key (organisation_id, outlet_id) references public.outlets(organisation_id, id),
  foreign key (organisation_id, customer_id) references public.customers(organisation_id, id)
);
create index loyalty_sales_recent on public.loyalty_sales (organisation_id, recorded_at desc);

create table public.loyalty_reversals (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null,
  sale_id uuid not null,
  reason text not null check (length(btrim(reason)) between 1 and 240),
  actor_id uuid not null,
  recorded_at timestamptz not null default now(),
  unique (organisation_id, sale_id),
  foreign key (organisation_id, sale_id) references public.loyalty_sales(organisation_id, id)
);

create table public.loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null,
  sale_id uuid not null,
  customer_id uuid not null,
  event text not null check (event in ('earned', 'redeemed', 'earn_reversed', 'redemption_returned')),
  delta integer not null check (delta <> 0),
  actor_id uuid not null,
  recorded_at timestamptz not null default now(),
  unique (organisation_id, sale_id, event),
  check ((delta > 0) = (event in ('earned', 'redemption_returned'))),
  foreign key (organisation_id, sale_id, customer_id)
    references public.loyalty_sales(organisation_id, id, customer_id)
);
create index loyalty_balance_by_customer on public.loyalty_ledger (organisation_id, customer_id);

alter table public.loyalty_sales enable row level security;
alter table public.loyalty_reversals enable row level security;
alter table public.loyalty_ledger enable row level security;
revoke all on public.loyalty_sales, public.loyalty_reversals, public.loyalty_ledger from public, anon, authenticated;
grant select on public.loyalty_sales, public.loyalty_reversals, public.loyalty_ledger to authenticated;

create policy "Members read sales at accessible outlets" on public.loyalty_sales for select to authenticated
using (exists (select 1 from public.outlets o where o.organisation_id = loyalty_sales.organisation_id and o.id = loyalty_sales.outlet_id));
create policy "Members read reversals for visible sales" on public.loyalty_reversals for select to authenticated
using (exists (select 1 from public.loyalty_sales s where s.organisation_id = loyalty_reversals.organisation_id and s.id = loyalty_reversals.sale_id));
create policy "Owners read their café points ledger" on public.loyalty_ledger for select to authenticated
using (exists (select 1 from public.organisation_memberships m where m.organisation_id = loyalty_ledger.organisation_id
  and m.user_id = (select auth.uid()) and m.role = 'owner' and m.active));

create function cafe_private.loyalty_balance(p_cafe uuid, p_customer uuid)
returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(l.delta), 0) from public.loyalty_ledger l
    where l.organisation_id = p_cafe and l.customer_id = p_customer
$$;

create function cafe_private.check_contact_lookup(p_actor uuid, p_phone text)
returns void language plpgsql set search_path = '' as $$
declare current_minute timestamptz := date_trunc('minute', now());
declare lookup_count integer;
begin
  if coalesce(p_phone, '') !~ '^\+91[6-9][0-9]{9}$' then
    raise exception 'Enter a valid Indian mobile number.';
  end if;
  insert into cafe_private.customer_lookup_limits as limits (user_id, window_start, requests)
    values (p_actor, current_minute, 1)
    on conflict (user_id) do update set window_start = current_minute,
      requests = case when limits.window_start = current_minute then limits.requests + 1 else 1 end
    returning requests into lookup_count;
  if lookup_count > 30 then raise exception 'Too many lookups. Try again in a minute.'; end if;
end
$$;

create function public.cafe_find_loyalty_customer(p_cafe uuid, p_outlet uuid, p_phone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := cafe_private.assert_access(p_cafe, p_outlet, false);
begin
  if p_outlet is null then raise exception 'Choose an outlet.'; end if;
  perform cafe_private.check_contact_lookup(actor, p_phone);
  return (select jsonb_build_object('id', c.id, 'name', c.display_name,
    'last4', right(contact.phone, 4), 'points', cafe_private.loyalty_balance(p_cafe, c.id))
    from cafe_private.customer_contacts contact
      join public.customers c on c.organisation_id = contact.organisation_id and c.id = contact.customer_id
    where contact.organisation_id = p_cafe and contact.phone = p_phone and (
      c.registration_outlet_id = p_outlet or exists (select 1 from public.organisation_memberships m
        where m.organisation_id = p_cafe and m.user_id = actor and m.role = 'owner' and m.active)
    ));
end
$$;

create function public.cafe_register_loyalty_customer(p_cafe uuid, p_outlet uuid, p_phone text, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := cafe_private.assert_access(p_cafe, p_outlet, false);
declare customer uuid;
begin
  if p_outlet is null or coalesce(length(btrim(p_name)), 0) not between 1 and 100 then
    raise exception 'Choose an outlet and enter a customer name.';
  end if;
  perform cafe_private.check_contact_lookup(actor, p_phone);
  perform 1 from public.organisations where id = p_cafe for update;
  perform cafe_private.assert_access(p_cafe, p_outlet, false);
  if exists (select 1 from cafe_private.customer_contacts where organisation_id = p_cafe and phone = p_phone) then
    raise exception 'Registration could not be completed. Search at the current outlet or ask the owner for help.';
  end if;
  insert into public.customers (organisation_id, registration_outlet_id, display_name)
    values (p_cafe, p_outlet, btrim(p_name)) returning id into customer;
  insert into cafe_private.customer_contacts (organisation_id, customer_id, phone)
    values (p_cafe, customer, p_phone);
  insert into public.cafe_audit_events (organisation_id, actor_id, action, subject_id)
    values (p_cafe, actor, 'customer_registered', customer);
  return jsonb_build_object('id', customer, 'name', btrim(p_name), 'last4', right(p_phone, 4), 'points', 0);
end
$$;

create function public.cafe_record_loyalty_sale(
  p_cafe uuid, p_outlet uuid, p_customer uuid, p_request uuid, p_receipt text,
  p_eligible bigint, p_paid bigint, p_redeem integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := cafe_private.assert_access(p_cafe, p_outlet, false);
declare receipt_no text := upper(btrim(p_receipt));
declare rate smallint;
declare earned integer;
declare sale public.loyalty_sales;
begin
  if p_outlet is null or p_customer is null or p_request is null or coalesce(length(receipt_no), 0) not between 1 and 64
    or p_eligible is null or p_eligible not between 1 and 100000000
    or p_paid is null or p_paid not between 0 and 100000000
    or p_redeem is null or p_redeem not between 0 and 1000000
    or p_redeem::bigint * 100 > p_eligible then
    raise exception 'Check the receipt, amounts, and points to redeem.';
  end if;

  -- Checkout, reversal and customer registration share this lock for a café.
  select points_per_hundred into rate from public.organisations where id = p_cafe for update;
  perform cafe_private.assert_access(p_cafe, p_outlet, false);

  select * into sale from public.loyalty_sales where organisation_id = p_cafe and request_id = p_request;
  if found then
    if (sale.actor_id, sale.outlet_id, sale.customer_id, sale.receipt, sale.eligible_paise,
        sale.pos_paid_paise, sale.redeemed_points) is distinct from
       (actor, p_outlet, p_customer, receipt_no, p_eligible, p_paid, p_redeem) then
      raise exception 'This submission was already used with different sale details.' using errcode = '23505';
    end if;
    return jsonb_build_object('id', sale.id, 'earned', sale.earned_points, 'redeemed', sale.redeemed_points, 'replayed', true);
  end if;
  if exists (select 1 from public.loyalty_sales where organisation_id = p_cafe and outlet_id = p_outlet and receipt = receipt_no) then
    raise exception 'This receipt has already been recorded at this outlet.' using errcode = '23505';
  end if;
  if not exists (select 1 from public.customers c
      join cafe_private.customer_contacts contact on contact.organisation_id = c.organisation_id and contact.customer_id = c.id
      where c.organisation_id = p_cafe and c.id = p_customer and (
        c.registration_outlet_id = p_outlet or exists (select 1 from public.organisation_memberships m
          where m.organisation_id = p_cafe and m.user_id = actor and m.role = 'owner' and m.active)
      )) then
    raise exception 'Find a registered customer for this outlet before recording the sale.';
  end if;
  if p_redeem > cafe_private.loyalty_balance(p_cafe, p_customer) then
    raise exception 'This customer does not have enough points to redeem that amount.';
  end if;

  earned := ((p_eligible - p_redeem::bigint * 100) * rate / 10000)::integer;
  insert into public.loyalty_sales (organisation_id, outlet_id, customer_id, receipt, request_id,
    eligible_paise, pos_paid_paise, points_per_hundred, redeemed_points, earned_points, actor_id)
    values (p_cafe, p_outlet, p_customer, receipt_no, p_request, p_eligible, p_paid, rate, p_redeem, earned, actor)
    returning * into sale;
  insert into public.loyalty_ledger (organisation_id, sale_id, customer_id, event, delta, actor_id)
    select p_cafe, sale.id, p_customer, changes.event, changes.delta, actor
    from (values ('earned', earned), ('redeemed', -p_redeem)) as changes(event, delta)
    where changes.delta <> 0;
  insert into public.cafe_audit_events (organisation_id, actor_id, action, subject_id, details)
    values (p_cafe, actor, 'loyalty_sale_recorded', sale.id, jsonb_build_object('outlet_id', p_outlet));
  return jsonb_build_object('id', sale.id, 'earned', earned, 'redeemed', p_redeem, 'replayed', false);
end
$$;

create function public.cafe_reverse_loyalty_sale(p_cafe uuid, p_sale uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := cafe_private.assert_access(p_cafe, null, true);
declare reason_text text := btrim(p_reason);
declare sale public.loyalty_sales;
declare reversal public.loyalty_reversals;
begin
  if coalesce(length(reason_text), 0) not between 1 and 240 then raise exception 'Enter a correction reason.'; end if;
  perform 1 from public.organisations where id = p_cafe for update;
  perform cafe_private.assert_access(p_cafe, null, true);
  select * into sale from public.loyalty_sales where organisation_id = p_cafe and id = p_sale;
  if not found then raise exception 'This sale is unavailable to this café.'; end if;

  select * into reversal from public.loyalty_reversals where organisation_id = p_cafe and sale_id = p_sale;
  if found then
    if reversal.actor_id = actor and reversal.reason = reason_text then return reversal.id; end if;
    raise exception 'This sale has already been reversed.' using errcode = '23505';
  end if;
  if cafe_private.loyalty_balance(p_cafe, sale.customer_id) + sale.redeemed_points - sale.earned_points < 0 then
    raise exception 'These earned points have already been used. The reversal would make the balance negative.';
  end if;

  insert into public.loyalty_reversals (organisation_id, sale_id, reason, actor_id)
    values (p_cafe, p_sale, reason_text, actor) returning * into reversal;
  insert into public.loyalty_ledger (organisation_id, sale_id, customer_id, event, delta, actor_id)
    select p_cafe, p_sale, sale.customer_id, changes.event, changes.delta, actor
    from (values ('earn_reversed', -sale.earned_points), ('redemption_returned', sale.redeemed_points)) as changes(event, delta)
    where changes.delta <> 0;
  insert into public.cafe_audit_events (organisation_id, actor_id, action, subject_id, details)
    values (p_cafe, actor, 'loyalty_sale_reversed', p_sale, jsonb_build_object('reversal_id', reversal.id));
  return reversal.id;
end
$$;

revoke execute on function public.cafe_find_loyalty_customer(uuid, uuid, text),
  public.cafe_register_loyalty_customer(uuid, uuid, text, text),
  public.cafe_record_loyalty_sale(uuid, uuid, uuid, uuid, text, bigint, bigint, integer),
  public.cafe_reverse_loyalty_sale(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.cafe_find_loyalty_customer(uuid, uuid, text),
  public.cafe_register_loyalty_customer(uuid, uuid, text, text),
  public.cafe_record_loyalty_sale(uuid, uuid, uuid, uuid, text, bigint, bigint, integer),
  public.cafe_reverse_loyalty_sale(uuid, uuid, text) to authenticated;

