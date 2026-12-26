-- Phase 1: a private, capability-scoped founder console. No service restrictions,
-- new payment operations or customer-level records are exposed by this migration.
create schema cafe_admin;
revoke all on schema cafe_admin from public, anon, authenticated;

create table cafe_admin.admin_accounts (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('super_admin','finance_admin','support_admin','technical_admin','analyst')),
  active boolean not null default true,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create table cafe_admin.role_capabilities (
  role text not null check (role in ('super_admin','finance_admin','support_admin','technical_admin','analyst')),
  capability text not null,
  primary key (role, capability)
);
insert into cafe_admin.role_capabilities values
  ('super_admin','admin.access'),('super_admin','overview.read'),
  ('super_admin','business.read'),('super_admin','commerce.legacy');

create table cafe_admin.audit_events (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid default auth.uid(),
  action text not null,
  target_id uuid,
  organisation_id uuid references public.organisations,
  reason text not null
);
create index admin_audit_time on cafe_admin.audit_events(occurred_at desc,id desc);
create index admin_audit_business on cafe_admin.audit_events(organisation_id,occurred_at desc,id desc);
create index admin_business_page on public.organisations(created_at desc,id desc);
create index admin_business_active_page on public.organisations(active,created_at desc,id desc);
create index admin_commerce_purchase_page on cafe_commerce.purchases(organisation_id,created_at desc,id desc);
create index admin_commerce_activity on cafe_commerce.audit_events(occurred_at desc,id desc);
create extension if not exists pg_trgm with schema extensions;
create index admin_trading_name on public.organisations using gin(lower(name) extensions.gin_trgm_ops);
create index admin_legal_name on cafe_commerce.business_profiles using gin(lower(legal_name) extensions.gin_trgm_ops);
create index admin_commerce_audit_page on cafe_commerce.audit_events(organisation_id,created_at desc,id desc);

alter table cafe_admin.admin_accounts enable row level security;
alter table cafe_admin.role_capabilities enable row level security;
alter table cafe_admin.audit_events enable row level security;
revoke all on all tables in schema cafe_admin from public,anon,authenticated;

-- Only the existing trusted founder provisioning is active during Phase 1.
-- Keep that allowlist authoritative, and mirror it so future roles can be
-- introduced without changing the session or opening public registration.
insert into cafe_admin.admin_accounts(user_id,role)
select user_id,'super_admin' from cafe_commerce.founder_allowlist;
insert into cafe_admin.audit_events(action,target_id,reason)
select 'founder_migrated',user_id,'Imported existing founder allowlist' from cafe_commerce.founder_allowlist;

create function cafe_admin.sync_founder() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into cafe_admin.admin_accounts(user_id,role,active) values(new.user_id,'super_admin',true)
    on conflict(user_id) do update set role='super_admin',active=true,updated_at=clock_timestamp();
    insert into cafe_admin.audit_events(action,target_id,reason)
      values('founder_granted',new.user_id,'Trusted founder provisioning');
    return new;
  end if;
  update cafe_admin.admin_accounts set active=false,updated_at=clock_timestamp() where user_id=old.user_id;
  insert into cafe_admin.audit_events(action,target_id,reason)
    values('founder_revoked',old.user_id,'Trusted founder revocation');
  return old;
end $$;
create trigger sync_admin_founder after insert or delete on cafe_commerce.founder_allowlist
for each row execute function cafe_admin.sync_founder();

-- Serialize trusted removals, including auth account deletion. A replacement
-- founder must be confirmed and provisioned first. App roles have no direct DML.
create function cafe_admin.guard_last_founder() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.active and old.role='super_admin' and
     (tg_op='DELETE' or not new.active or new.role<>'super_admin' or new.user_id<>old.user_id) then
    perform pg_advisory_xact_lock(2612, 100);
    if not exists(select from cafe_admin.admin_accounts a
      join cafe_commerce.founder_allowlist f on f.user_id=a.user_id
      join auth.users u on u.id=a.user_id
      where a.user_id<>old.user_id and a.active and a.role='super_admin'
        and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Provision a replacement founder first.' using errcode='23514'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger protect_last_founder before update or delete on cafe_admin.admin_accounts
for each row execute function cafe_admin.guard_last_founder();

create function cafe_admin.require_admin(required_capability text) returns uuid
language plpgsql set search_path='' as $$
declare u uuid;
begin
  u:=cafe_private.verified_actor();
  if not exists(select from cafe_admin.admin_accounts a
    join cafe_admin.role_capabilities r on r.role=a.role
    join cafe_commerce.founder_allowlist f on f.user_id=a.user_id
    where a.user_id=u and a.active and a.role='super_admin' and r.capability=required_capability
      and exists(select from cafe_admin.role_capabilities b where b.role=a.role and b.capability='admin.access'))
  then raise exception 'Founder access is required.' using errcode='42501'; end if;
  perform cafe_private.mfa();
  return u;
exception when insufficient_privilege then
  -- Denied transactions roll back table inserts. Use the restricted server log.
  raise log 'Admin denial actor=% capability=%',auth.uid(),required_capability;
  raise;
end $$;

-- Old founder reads and mutations must also observe the current capability
-- and revocation, not a separate legacy permission path.
create or replace function cafe_commerce.require_founder() returns void
language plpgsql set search_path='' as $$
begin
  perform cafe_admin.require_admin('commerce.legacy');
end $$;

-- Keep the existing response contract and protect the sensitive legacy read.
alter function public.cafe_founder_crm() set schema cafe_admin;
revoke all on function cafe_admin.cafe_founder_crm() from public,anon,authenticated;
create function public.cafe_founder_crm() returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  result:=cafe_admin.cafe_founder_crm();
  insert into cafe_admin.audit_events(action,reason) values('founder_inbox_viewed','Authorized founder inbox read');
  return result;
end $$;
revoke all on function public.cafe_founder_crm() from public,anon;
grant execute on function public.cafe_founder_crm() to authenticated;

create function public.cafe_admin_access() returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_admin.require_admin('admin.access');
begin
  return jsonb_build_object('role','super_admin','email',(select email from auth.users where id=u));
end $$;

create function public.cafe_admin_overview(p_days integer default 30) returns jsonb
language plpgsql security definer set search_path='' as $$
declare period_start timestamptz;
begin
  perform cafe_admin.require_admin('overview.read');
  if p_days is null or p_days not in (7,30,90) then
    raise exception 'Invalid reporting period.' using errcode='22023';
  end if;
  period_start:=((now() at time zone 'Asia/Kolkata')::date - (p_days-1))::timestamp at time zone 'Asia/Kolkata';
  return jsonb_build_object(
    'as_of',now(),'period_start',period_start,
    'registrations',(select count(*) from public.organisations where created_at>=period_start and created_at<=now()),
    'previous_registrations',(select count(*) from public.organisations where created_at>=period_start-p_days*interval '24 hours' and created_at<period_start),
    'businesses',(select count(*) from public.organisations),
    'active_businesses',(select count(*) from public.organisations where active),
    'inactive_businesses',(select count(*) from public.organisations where not active),
    'outlets',(select count(*) from public.outlets o join public.organisations g on g.id=o.organisation_id where o.active and g.active),
    'loyalty_customers',(select count(*) from cafe_private.customer_portal_links l join public.customers c on c.id=l.customer_id and c.active join public.organisations g on g.id=l.organisation_id and g.active),
    'pending_reviews',(select count(*) from cafe_commerce.business_profiles p left join cafe_commerce.business_reviews r on r.organisation_id=p.organisation_id where coalesce(r.status,'pending')='pending'),
    'open_enquiries',(select count(*) from cafe_commerce.enquiries where status<>'resolved'),
    'simulated_plans',(select count(*) from cafe_commerce.subscriptions where status='active' and current_period_end>now()),
    'revenue_status','not_connected',
    'activity',coalesce((select jsonb_agg(to_jsonb(x) order by occurred_at desc,id desc) from (
      select * from (
        (select a.id,a.occurred_at,a.action,a.organisation_id,g.name as business_name from cafe_admin.audit_events a left join public.organisations g on g.id=a.organisation_id where a.occurred_at>=period_start order by a.occurred_at desc,a.id desc limit 12)
        union all
        (select a.id,a.occurred_at,a.action,a.organisation_id,g.name as business_name from cafe_commerce.audit_events a left join public.organisations g on g.id=a.organisation_id where a.occurred_at>=period_start order by a.occurred_at desc,a.id desc limit 12)
      ) events order by occurred_at desc,id desc limit 12
    ) x),'[]'::jsonb)
  );
end $$;

-- Stable, bounded keyset pagination. The directory contains business names and
-- counts only; contact details are fetched by a separate audited detail call.
create function public.cafe_admin_business_list(p_search text default '',p_state text default 'all',
  p_review text default 'all',p_before_at timestamptz default null,p_before_id uuid default null,p_limit integer default 25)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q text:=lower(btrim(coalesce(p_search,''))); pattern text; result jsonb;
begin
  perform cafe_admin.require_admin('business.read');
  if length(q)>100 or p_state is null or p_state not in ('all','active','inactive')
    or p_review is null or p_review not in ('all','unsubmitted','pending','reviewed','needs_changes')
    or (p_before_at is null)<>(p_before_id is null) or p_limit is null or p_limit not between 1 and 50
  then raise exception 'Invalid directory filters.' using errcode='22023'; end if;
  pattern:='%'||replace(replace(replace(q,'!','!!'),'%','!%'),'_','!_')||'%';
  with candidates as materialized (
    select g.id,g.name,g.created_at,g.active,p.legal_name,
      case when p.organisation_id is null then 'unsubmitted' else coalesce(r.status,'pending') end as review_status,
      row_number() over(order by g.created_at desc,g.id desc) as n
    from public.organisations g
    left join cafe_commerce.business_profiles p on p.organisation_id=g.id
    left join cafe_commerce.business_reviews r on r.organisation_id=g.id
    where (p_state='all' or g.active=(p_state='active'))
      and (p_review='all' or p_review=case when p.organisation_id is null then 'unsubmitted' else coalesce(r.status,'pending') end)
      and (q='' or g.id in (
        select id from public.organisations where lower(name) like pattern escape '!'
        union all select organisation_id from cafe_commerce.business_profiles where lower(legal_name) like pattern escape '!'
        union all select case when q ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then q::uuid end))
      and (p_before_at is null or (g.created_at,g.id)<(p_before_at,p_before_id))
    order by g.created_at desc,g.id desc limit p_limit+1
  ), visible as (
    select c.id,c.name,c.created_at,c.active,c.legal_name,c.review_status,c.n,
      (select count(*) from public.outlets o where o.organisation_id=c.id and o.active) as outlets,
      (select count(*) from public.organisation_memberships m where m.organisation_id=c.id and m.active and m.role='staff') as staff_count,
      (select case when s.current_period_end<=now() then 'expired' else s.status end from cafe_commerce.subscriptions s where s.organisation_id=c.id) as simulated_plan_status
    from candidates c where c.n<=p_limit
  )
  select jsonb_build_object('as_of',now(),'items',coalesce((select jsonb_agg(to_jsonb(v)-'n' order by v.n) from visible v),'[]'::jsonb),
    'next',case when exists(select from candidates where n>p_limit) then
      (select jsonb_build_object('at',created_at,'id',id) from candidates where n=p_limit) else null end) into result;
  return result;
end $$;

create function public.cafe_admin_business_detail(p_business uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_admin.require_admin('business.read'); result jsonb;
begin
  select jsonb_build_object('as_of',now(),'id',g.id,'name',g.name,'created_at',g.created_at,'active',g.active,
    'profile',(select jsonb_build_object('legal_name',p.legal_name,'contact_email',p.contact_email,'contact_phone',p.contact_phone,'gstin',p.gstin,'address',p.address,'updated_at',p.updated_at,'gstin_format_only',true) from cafe_commerce.business_profiles p where p.organisation_id=g.id),
    'review',(select jsonb_build_object('status',r.status,'notes',r.notes,'updated_at',r.updated_at) from cafe_commerce.business_reviews r where r.organisation_id=g.id),
    'owner_contacts',coalesce((select jsonb_agg(email order by email) from (select a.email from public.organisation_memberships m join auth.users a on a.id=m.user_id where m.organisation_id=g.id and m.active and m.role='owner' order by a.email limit 50) owner_rows),'[]'::jsonb),
    'outlets',coalesce((select jsonb_agg(to_jsonb(o) order by name,id) from (select id,name,active from public.outlets where organisation_id=g.id order by name,id limit 50) o),'[]'::jsonb),
    'outlet_count',(select count(*) from public.outlets where organisation_id=g.id),
    'staff_count',(select count(*) from public.organisation_memberships where organisation_id=g.id and active and role='staff'),
    'loyalty_customers',(select count(*) from cafe_private.customer_portal_links l join public.customers c on c.id=l.customer_id and c.active where l.organisation_id=g.id and g.active),
    'simulation_enabled',exists(select from cafe_commerce.simulation_opt_ins where organisation_id=g.id and enabled),
    'subscription',(select jsonb_build_object('plan_code',s.plan_code,'plan_name',p.name,'status',case when s.current_period_end<=now() then 'expired' else s.status end,'amount_paise',s.amount_paise,'started_at',s.started_at,'current_period_end',s.current_period_end,'is_simulation',true) from cafe_commerce.subscriptions s join cafe_commerce.plans p on p.code=s.plan_code where s.organisation_id=g.id),
    'purchases',coalesce((select jsonb_agg(to_jsonb(p) order by created_at desc,id desc) from (select id,plan_name,amount_paise,currency,status,is_simulation,created_at from cafe_commerce.purchases where organisation_id=g.id order by created_at desc,id desc limit 25) p),'[]'::jsonb),
    'activity',coalesce((select jsonb_agg(to_jsonb(x) order by occurred_at desc,id desc) from (
      select * from (
        (select id,occurred_at,action from cafe_admin.audit_events where organisation_id=g.id order by occurred_at desc,id desc limit 25)
        union all
        (select id,occurred_at,action from cafe_commerce.audit_events where organisation_id=g.id order by occurred_at desc,id desc limit 25)
      ) events order by occurred_at desc,id desc limit 25
    ) x),'[]'::jsonb)
  ) into result from public.organisations g where g.id=p_business;
  if result is null then return null; end if;
  insert into cafe_admin.audit_events(actor_id,action,organisation_id,reason)
    values(u,'business_profile_viewed',p_business,'Authorized business profile read');
  return result;
end $$;

revoke all on all functions in schema cafe_admin from public,anon,authenticated;
revoke all on function public.cafe_admin_access(),public.cafe_admin_overview(integer),
  public.cafe_admin_business_list(text,text,text,timestamptz,uuid,integer),public.cafe_admin_business_detail(uuid) from public,anon;
grant execute on function public.cafe_admin_access(),public.cafe_admin_overview(integer),
  public.cafe_admin_business_list(text,text,text,timestamptz,uuid,integer),public.cafe_admin_business_detail(uuid) to authenticated;
