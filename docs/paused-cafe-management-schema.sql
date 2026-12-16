create schema cafe_private;
revoke all on schema cafe_private from public, anon, authenticated;

create table cafe_private.cafes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 100),
  points_per_100 integer not null default 10 check (points_per_100 between 0 and 100),
  is_demo boolean not null default false
);

create table cafe_private.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  cafe_id uuid not null references cafe_private.cafes(id),
  role text not null check (role in ('owner', 'staff')),
  name text not null
);

create table cafe_private.customers (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references cafe_private.cafes(id),
  name text not null check (length(name) between 1 and 100),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (email is null or (length(email) <= 254 and email ~ '^[^ @]+@[^ @]+\.[^ @]+$')),
  sms boolean not null default false,
  whatsapp boolean not null default false,
  created_at timestamptz not null default now(),
  unique (cafe_id, id),
  unique (cafe_id, phone)
);

create table cafe_private.consent_events (
  id bigint generated always as identity primary key,
  cafe_id uuid not null references cafe_private.cafes(id),
  customer_id uuid not null,
  channel text not null check (channel in ('sms', 'whatsapp')),
  opted_in boolean not null,
  source text not null check (length(source) between 1 and 120),
  actor uuid not null,
  created_at timestamptz not null default now(),
  foreign key (cafe_id, customer_id) references cafe_private.customers(cafe_id, id)
);

create table cafe_private.rewards (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references cafe_private.cafes(id),
  name text not null check (length(name) between 1 and 80),
  points integer not null check (points between 1 and 100000),
  discount bigint not null check (discount between 1 and 100000000),
  active boolean not null default true,
  unique (cafe_id, id)
);

create table cafe_private.sales (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references cafe_private.cafes(id),
  customer_id uuid,
  receipt text not null check (length(receipt) between 1 and 64),
  sold_on date not null,
  subtotal bigint not null check (subtotal between 1 and 100000000),
  discount bigint not null check (discount >= 0),
  reward_discount bigint not null default 0 check (reward_discount >= 0),
  cogs bigint check (cogs between 0 and 100000000),
  earned integer not null check (earned >= 0),
  redeemed integer not null default 0 check (redeemed >= 0),
  reward_id uuid,
  reward_name text,
  actor uuid not null,
  created_at timestamptz not null default now(),
  unique (cafe_id, receipt),
  unique (cafe_id, id),
  foreign key (cafe_id, customer_id) references cafe_private.customers(cafe_id, id),
  foreign key (cafe_id, reward_id) references cafe_private.rewards(cafe_id, id),
  check (discount + reward_discount <= subtotal)
);

create table cafe_private.refunds (
  sale_id uuid primary key,
  cafe_id uuid not null references cafe_private.cafes(id),
  amount bigint not null check (amount >= 0),
  reason text not null check (length(reason) between 1 and 200),
  refunded_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  actor uuid not null,
  created_at timestamptz not null default now(),
  foreign key (cafe_id, sale_id) references cafe_private.sales(cafe_id, id)
);

create table cafe_private.loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references cafe_private.cafes(id),
  customer_id uuid not null,
  sale_id uuid,
  event text not null check (event in ('earn', 'redeem', 'refund_earn', 'refund_redeem', 'adjustment')),
  points integer not null check (points <> 0),
  reason text,
  happened_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  actor uuid not null,
  created_at timestamptz not null default now(),
  unique (cafe_id, sale_id, event),
  foreign key (cafe_id, customer_id) references cafe_private.customers(cafe_id, id),
  foreign key (cafe_id, sale_id) references cafe_private.sales(cafe_id, id)
);

create table cafe_private.expenses (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references cafe_private.cafes(id),
  spent_on date not null,
  category text not null check (category in ('Rent', 'Wages', 'Utilities', 'Other')),
  description text not null check (length(description) between 1 and 160),
  amount bigint not null check (amount between 1 and 100000000),
  actor uuid not null,
  created_at timestamptz not null default now()
);

create table cafe_private.expense_reviews (
  cafe_id uuid not null references cafe_private.cafes(id),
  starts_on date not null,
  ends_on date not null,
  actor uuid not null,
  primary key (cafe_id, starts_on, ends_on),
  check (starts_on <= ends_on)
);

create index cafe_customer_history on cafe_private.sales (cafe_id, customer_id, sold_on);
create index cafe_loyalty_balance on cafe_private.loyalty_ledger (cafe_id, customer_id);
create index cafe_expense_dates on cafe_private.expenses (cafe_id, spent_on);

alter table cafe_private.cafes enable row level security;
alter table cafe_private.members enable row level security;
alter table cafe_private.customers enable row level security;
alter table cafe_private.consent_events enable row level security;
alter table cafe_private.rewards enable row level security;
alter table cafe_private.sales enable row level security;
alter table cafe_private.refunds enable row level security;
alter table cafe_private.loyalty_ledger enable row level security;
alter table cafe_private.expenses enable row level security;
alter table cafe_private.expense_reviews enable row level security;

create function cafe_private.member(owner_only boolean default false)
returns cafe_private.members language plpgsql stable set search_path = '' as $$
declare
  member_row cafe_private.members;
begin
  select * into member_row from cafe_private.members where user_id = auth.uid();
  if member_row.user_id is null or (owner_only and member_row.role <> 'owner') then
    raise exception 'You do not have permission for this action.' using errcode = '42501';
  end if;
  return member_row;
end
$$;

create function cafe_private.points(cafe uuid, customer uuid)
returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(points), 0) from cafe_private.loyalty_ledger
  where cafe_id = cafe and customer_id = customer
$$;

create function cafe_private.record_sale(member_row cafe_private.members, entry jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare
  sale_id uuid;
  cafe uuid := member_row.cafe_id;
  receipt_no text := upper(btrim(entry->>'receipt'));
  sale_day date := (entry->>'sold_on')::date;
  subtotal_amount bigint := (entry->>'subtotal')::bigint;
  discount_amount bigint := coalesce((entry->>'discount')::bigint, 0);
  cost_amount bigint := (entry->>'cogs')::bigint;
  customer uuid := (entry->>'customer_id')::uuid;
  reward uuid := (entry->>'reward_id')::uuid;
  selected cafe_private.rewards;
  reward_amount bigint := 0;
  point_cost integer := 0;
  point_earn integer := 0;
  earn_rate integer;
begin
  if receipt_no is null or length(receipt_no) not between 1 and 64
    or sale_day is null or sale_day > (now() at time zone 'Asia/Kolkata')::date
    or subtotal_amount is null or subtotal_amount not between 1 and 100000000
    or discount_amount not between 0 and subtotal_amount
    or cost_amount not between 0 and 100000000 then
    raise exception 'Check the receipt, date, and sale amounts.';
  end if;
  if member_row.role <> 'owner' and cost_amount is not null then
    raise exception 'Only an owner can enter ingredient costs.' using errcode = '42501';
  end if;

  -- A single lock serializes writes for this café and protects the shared points balance.
  select points_per_100 into earn_rate from cafe_private.cafes where id = cafe for update;
  if exists (select 1 from cafe_private.sales where cafe_id = cafe and receipt = receipt_no) then
    raise exception 'Receipt % already exists.', receipt_no using errcode = '23505';
  end if;
  if customer is not null and not exists (
    select 1 from cafe_private.customers where cafe_id = cafe and id = customer
  ) then
    raise exception 'Find a customer at this café before recording the sale.';
  end if;
  if reward is not null then
    select * into selected from cafe_private.rewards where cafe_id = cafe and id = reward and active;
    if selected.id is null or customer is null then
      raise exception 'Select an active reward and a customer.';
    end if;
    if cafe_private.points(cafe, customer) < selected.points then
      raise exception 'This customer has insufficient points for that reward.';
    end if;
    if selected.discount > subtotal_amount - discount_amount then
      raise exception 'The reward is worth more than the remaining bill.';
    end if;
    reward_amount := selected.discount;
    point_cost := selected.points;
  end if;
  if customer is not null then
    point_earn := ((subtotal_amount - discount_amount - reward_amount) * earn_rate / 10000)::integer;
  end if;

  insert into cafe_private.sales (
    cafe_id, customer_id, receipt, sold_on, subtotal, discount, reward_discount,
    cogs, earned, redeemed, reward_id, reward_name, actor
  ) values (
    cafe, customer, receipt_no, sale_day, subtotal_amount, discount_amount, reward_amount,
    cost_amount, point_earn, point_cost, reward, selected.name, member_row.user_id
  ) returning id into sale_id;

  insert into cafe_private.loyalty_ledger (cafe_id, customer_id, sale_id, event, points, happened_on, actor)
  select cafe, customer, sale_id, event, points, sale_day, member_row.user_id
  from (values ('earn', point_earn), ('redeem', -point_cost)) as changes(event, points)
  where points <> 0;
  return sale_id;
end
$$;

create function public.cafe_sales(entries jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member_row cafe_private.members := cafe_private.member();
  entry jsonb;
  sale_id uuid;
  sale_ids uuid[] := '{}';
begin
  if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries) not between 1 and 200 then
    raise exception 'Submit between 1 and 200 sales.';
  end if;
  foreach entry in array array(select value from jsonb_array_elements(entries)) loop
    sale_id := cafe_private.record_sale(member_row, entry);
    sale_ids := array_append(sale_ids, sale_id);
  end loop;
  return jsonb_build_object('ids', sale_ids);
end
$$;

create function public.cafe_find_customer(phone_number text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  member_row cafe_private.members := cafe_private.member();
begin
  return (select jsonb_build_object('id', c.id, 'name', c.name, 'last4', right(c.phone, 4),
      'points', cafe_private.points(c.cafe_id, c.id))
    from cafe_private.customers c where c.cafe_id = member_row.cafe_id and c.phone = phone_number);
end
$$;

create function public.cafe_change(action text, details jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member_row cafe_private.members := cafe_private.member(true);
  cafe uuid := member_row.cafe_id;
  target uuid := (details->>'id')::uuid;
  original cafe_private.sales;
  previous cafe_private.customers;
  saved cafe_private.customers;
  text_reason text := btrim(details->>'reason');
  day_value date;
begin
  perform 1 from cafe_private.cafes where id = cafe for update;
  case action
    when 'customer' then
      if target is null then
        insert into cafe_private.customers (cafe_id, name, phone, email, sms, whatsapp)
        values (cafe, btrim(details->>'name'), details->>'phone', nullif(btrim(details->>'email'), ''),
          coalesce((details->>'sms')::boolean, false), coalesce((details->>'whatsapp')::boolean, false))
        returning * into saved;
      else
        select * into previous from cafe_private.customers where cafe_id = cafe and id = target;
        update cafe_private.customers set name = btrim(details->>'name'), phone = details->>'phone',
          email = nullif(btrim(details->>'email'), ''), sms = coalesce((details->>'sms')::boolean, false),
          whatsapp = coalesce((details->>'whatsapp')::boolean, false)
        where cafe_id = cafe and id = target returning * into saved;
        if not found then raise exception 'Customer not found.'; end if;
      end if;
      if (saved.sms is distinct from coalesce(previous.sms, false)
        or saved.whatsapp is distinct from coalesce(previous.whatsapp, false)
        or (previous.id is not null and previous.phone <> saved.phone and (saved.sms or saved.whatsapp)))
        and coalesce(length(btrim(details->>'source')), 0) not between 1 and 120 then
        raise exception 'Record how the messaging preference was confirmed.';
      end if;
      insert into cafe_private.consent_events (cafe_id, customer_id, channel, opted_in, source, actor)
      select cafe, saved.id, channel, new_value, btrim(details->>'source'), member_row.user_id
      from (values ('sms', saved.sms, coalesce(previous.sms, false)),
        ('whatsapp', saved.whatsapp, coalesce(previous.whatsapp, false))) as changes(channel, new_value, old_value)
      where new_value <> old_value or (previous.id is not null and previous.phone <> saved.phone and new_value);
      return jsonb_build_object('id', saved.id);
    when 'expense' then
      day_value := (details->>'spent_on')::date;
      if day_value is null or day_value > (now() at time zone 'Asia/Kolkata')::date then
        raise exception 'Enter an expense date no later than today.';
      end if;
      insert into cafe_private.expenses (cafe_id, spent_on, category, description, amount, actor)
      values (cafe, day_value, details->>'category', btrim(details->>'description'),
        (details->>'amount')::bigint, member_row.user_id);
      delete from cafe_private.expense_reviews where cafe_id = cafe and day_value between starts_on and ends_on;
    when 'expense_review' then
      if (details->>'ends_on')::date > (now() at time zone 'Asia/Kolkata')::date then
        raise exception 'Expenses can only be reviewed through today.';
      end if;
      insert into cafe_private.expense_reviews values (
        cafe, (details->>'starts_on')::date, (details->>'ends_on')::date, member_row.user_id
      ) on conflict do nothing;
    when 'sale_cost' then
      if details->>'cogs' is null then raise exception 'Enter the ingredient cost, including zero when appropriate.'; end if;
      update cafe_private.sales set cogs = (details->>'cogs')::bigint where cafe_id = cafe and id = target;
      if not found then raise exception 'Sale not found.'; end if;
    when 'refund' then
      select * into original from cafe_private.sales where cafe_id = cafe and id = target;
      if original.id is null then raise exception 'Sale not found.'; end if;
      if coalesce(length(text_reason), 0) not between 1 and 200 then raise exception 'Enter a refund reason.'; end if;
      if exists (select 1 from cafe_private.refunds where sale_id = original.id) then
        raise exception 'This sale has already been refunded.' using errcode = '23505';
      end if;
      insert into cafe_private.refunds (sale_id, cafe_id, amount, reason, actor)
      values (original.id, cafe, original.subtotal - original.discount - original.reward_discount, text_reason, member_row.user_id);
      insert into cafe_private.loyalty_ledger (cafe_id, customer_id, sale_id, event, points, reason, actor)
      select cafe, original.customer_id, original.id, event, points, text_reason, member_row.user_id
      from (values ('refund_earn', -original.earned), ('refund_redeem', original.redeemed)) as changes(event, points)
      where points <> 0;
    when 'rate' then
      update cafe_private.cafes set points_per_100 = (details->>'points_per_100')::integer where id = cafe;
    when 'reward' then
      if target is null then
        insert into cafe_private.rewards (cafe_id, name, points, discount)
        values (cafe, btrim(details->>'name'), (details->>'points')::integer, (details->>'discount')::bigint);
      else
        update cafe_private.rewards set active = (details->>'active')::boolean where cafe_id = cafe and id = target;
        if not found then raise exception 'Reward not found.'; end if;
      end if;
    when 'points' then
      if coalesce(length(text_reason), 0) not between 1 and 200
        or (details->>'points')::integer not between -100000 and 100000 then
        raise exception 'Enter a valid points change and a reason.';
      end if;
      if not exists (select 1 from cafe_private.customers where cafe_id = cafe and id = target) then
        raise exception 'Customer not found.';
      end if;
      insert into cafe_private.loyalty_ledger (cafe_id, customer_id, event, points, reason, actor)
      values (cafe, target, 'adjustment', (details->>'points')::integer, text_reason, member_row.user_id);
    else
      raise exception 'This action is unavailable.';
  end case;
  return jsonb_build_object('ok', true);
end
$$;

revoke execute on function public.cafe_sales(jsonb), public.cafe_find_customer(text),
  public.cafe_change(text, jsonb) from public, anon, authenticated;
grant execute on function public.cafe_sales(jsonb), public.cafe_find_customer(text),
  public.cafe_change(text, jsonb) to authenticated;

