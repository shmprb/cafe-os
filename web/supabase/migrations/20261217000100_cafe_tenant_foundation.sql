create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now()
);

create table public.outlets (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id),
  name text not null check (length(btrim(name)) between 1 and 100),
  unique (organisation_id, id),
  unique (organisation_id, name)
);

create table public.organisation_memberships (
  organisation_id uuid not null references public.organisations (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  active boolean not null default true,
  primary key (organisation_id, user_id)
);

create table public.outlet_assignments (
  organisation_id uuid not null,
  outlet_id uuid not null,
  user_id uuid not null,
  primary key (organisation_id, outlet_id, user_id),
  foreign key (organisation_id, outlet_id) references public.outlets (organisation_id, id) on delete cascade,
  foreign key (organisation_id, user_id) references public.organisation_memberships (organisation_id, user_id) on delete cascade
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null,
  registration_outlet_id uuid not null,
  display_name text not null check (length(btrim(display_name)) between 1 and 100),
  created_at timestamptz not null default now(),
  unique (organisation_id, id),
  foreign key (organisation_id, registration_outlet_id) references public.outlets (organisation_id, id)
);

create index membership_by_user on public.organisation_memberships (user_id, organisation_id);
create index assignment_by_user on public.outlet_assignments (user_id, organisation_id);
create index customer_by_outlet on public.customers (organisation_id, registration_outlet_id);

alter table public.organisations enable row level security;
alter table public.outlets enable row level security;
alter table public.organisation_memberships enable row level security;
alter table public.outlet_assignments enable row level security;
alter table public.customers enable row level security;

revoke all on public.organisations, public.outlets, public.organisation_memberships,
  public.outlet_assignments, public.customers from public, anon, authenticated;
grant select on public.organisations, public.outlets, public.organisation_memberships,
  public.outlet_assignments, public.customers to authenticated;
grant select, insert, update on public.organisations, public.outlets, public.organisation_memberships,
  public.outlet_assignments, public.customers to service_role;

create policy "Members read their active memberships"
on public.organisation_memberships for select to authenticated
using (active and user_id = (select auth.uid()));

create policy "Members read their organisations"
on public.organisations for select to authenticated
using (exists (
  select 1 from public.organisation_memberships membership
  where membership.organisation_id = organisations.id
    and membership.user_id = (select auth.uid())
));

create policy "Staff read their own outlet assignments"
on public.outlet_assignments for select to authenticated
using (user_id = (select auth.uid()) and exists (
  select 1 from public.organisation_memberships membership
  where membership.organisation_id = outlet_assignments.organisation_id
    and membership.user_id = (select auth.uid())
    and membership.role = 'staff'
));

create policy "Owners read all own outlets and staff read assigned outlets"
on public.outlets for select to authenticated
using (exists (
  select 1 from public.organisation_memberships membership
  where membership.organisation_id = outlets.organisation_id
    and membership.user_id = (select auth.uid())
    and (
      membership.role = 'owner' or exists (
        select 1 from public.outlet_assignments assignment
        where assignment.organisation_id = outlets.organisation_id
          and assignment.outlet_id = outlets.id
          and assignment.user_id = (select auth.uid())
      )
    )
));

create policy "Members read customers from visible outlets"
on public.customers for select to authenticated
using (exists (
  select 1 from public.outlets outlet
  where outlet.organisation_id = customers.organisation_id
    and outlet.id = customers.registration_outlet_id
));

