-- Commercial records are private. Only the organisation ID links them to the till.
create schema cafe_commerce;
revoke all on schema cafe_commerce from public,anon,authenticated;
create table cafe_commerce.founder_allowlist(user_id uuid primary key references auth.users on delete cascade);
create table cafe_commerce.enquiries(
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 name text not null,email text not null,topic text not null check(topic in ('invitation','demo','support')),
 message text not null,cafe_name text,phone text,connection_key text,
 status text not null default 'new' check(status in ('new','in_review','resolved')),status_note text,reference text not null unique default gen_random_uuid()::text
);
create index enquiries_time on cafe_commerce.enquiries(created_at);
create table cafe_commerce.business_profiles(
 organisation_id uuid primary key references public.organisations,
 legal_name text not null,contact_email text not null,contact_phone text,gstin text,address text, updated_by uuid not null,
 updated_at timestamptz not null default now()
);
create table cafe_commerce.business_reviews(organisation_id uuid primary key references cafe_commerce.business_profiles, notes text,updated_by uuid not null,
 status text not null default 'pending' check(status in ('pending','reviewed','needs_changes')),
  updated_at timestamptz not null default now()
);
create table cafe_commerce.simulation_opt_ins(organisation_id uuid primary key references public.organisations, enabled boolean not null,updated_by uuid not null);
create table cafe_commerce.plans(code text primary key, name text not null, monthly_paise integer not null check(monthly_paise>0),outlet_limit integer not null check(outlet_limit>0));
insert into cafe_commerce.plans values ('single-outlet','Single outlet',99900,1),('multi-outlet','Multi-outlet',199900,3);
create table cafe_commerce.purchases(
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.organisations,
 plan_code text not null references cafe_commerce.plans,amount_paise bigint not null check(amount_paise>0),plan_name text not null,currency text not null check(currency='INR'),status text not null check(status='simulated'),period_start timestamptz not null,period_end timestamptz not null,
 is_simulation boolean not null default true check(is_simulation),created_at timestamptz not null default now(),
 request_id uuid not null,actor_id uuid not null, unique(organisation_id,request_id)
);
create table cafe_commerce.subscriptions(
 organisation_id uuid primary key references public.organisations,
 plan_code text not null references cafe_commerce.plans, status text not null check(status in ('active','cancelled')),
 amount_paise bigint not null, updated_at timestamptz not null default now(), started_at timestamptz not null,current_period_end timestamptz not null check(current_period_end>started_at)
);
create table cafe_commerce.audit_events(
 id uuid primary key default gen_random_uuid(),occurred_at timestamptz not null default clock_timestamp(),actor uuid default auth.uid(),action text not null,
 entity_id uuid,organisation_id uuid,created_at timestamptz not null default clock_timestamp()
);
alter table cafe_commerce.founder_allowlist enable row level security;
alter table cafe_commerce.enquiries enable row level security;
alter table cafe_commerce.business_profiles enable row level security;
alter table cafe_commerce.business_reviews enable row level security;
alter table cafe_commerce.simulation_opt_ins enable row level security;
alter table cafe_commerce.plans enable row level security;
alter table cafe_commerce.purchases enable row level security;
alter table cafe_commerce.subscriptions enable row level security;
alter table cafe_commerce.audit_events enable row level security;
revoke all on all tables in schema cafe_commerce from public,anon,authenticated;

create function cafe_commerce.require_founder() returns void language plpgsql set search_path='' as $$
declare u uuid:=cafe_private.verified_actor();
begin
 if not exists(select from cafe_commerce.founder_allowlist where user_id=u) then
  raise exception 'Founder access is required.' using errcode='42501';
 end if;
 perform cafe_private.mfa();
end $$;

create function public.cafe_operator_manage_founder(account_email text,enabled boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 select id into strict u from auth.users where lower(email)=lower(trim(account_email)) and email_confirmed_at is not null;
 if enabled then insert into cafe_commerce.founder_allowlist values(u) on conflict do nothing;
 else delete from cafe_commerce.founder_allowlist where user_id=u; end if;
 insert into cafe_commerce.audit_events(action,entity_id) values(case when enabled then 'founder_added' else 'founder_removed' end,u);
 return u;
end $$;

create function cafe_commerce.check_contact(mail text,phone text) returns void language plpgsql set search_path='' as $$
begin
 if mail is null or length(mail)>254 or mail !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then raise exception 'Enter a valid email address.'; end if;
 if nullif(phone,'') is not null and phone !~ '^[+]?[0-9][0-9 -]{6,18}[0-9]$' then raise exception 'Enter a valid phone number or leave it blank.'; end if;
end $$;
create function public.cafe_submit_enquiry(p_name text,p_email text,p_topic text,p_message text,p_cafe_name text default null,p_phone text default null,p_key text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare mail text:=lower(trim(p_email)); eid uuid;
begin
 perform cafe_commerce.check_contact(mail,trim(p_phone));
 if p_topic is null or p_topic not in ('invitation','demo','support') then raise exception 'Choose invitation, demo or support.'; end if;
 if p_message is null or length(trim(p_message)) not between 5 and 1500 then raise exception 'Enter a message between 5 and 1500 characters.'; end if;
 if p_name is null or length(trim(p_name)) not between 1 and 100 or length(p_cafe_name)>100 or length(p_key)>64 then raise exception 'Check contact details.'; end if;
 -- Bound direct API calls too, even when callers rotate or omit their connection key.
 perform pg_advisory_xact_lock(3456100);
 if (select count(*) from cafe_commerce.enquiries where created_at>now()-interval '10 minutes' and (email=mail or connection_key=p_key))>=5
 or (select count(*) from cafe_commerce.enquiries where created_at>now()-interval '10 minutes')>=120 then raise exception 'RATE_LIMITED'; end if;
 insert into cafe_commerce.enquiries(name,email,topic,message,cafe_name,phone,connection_key)
 values(trim(p_name),mail,p_topic,trim(p_message),trim(p_cafe_name),trim(p_phone),p_key) returning id into eid;
 insert into cafe_commerce.audit_events(action,entity_id) values('enquiry_received',eid);
 return jsonb_build_object('received',true);
end $$;

create function cafe_commerce.details(c uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',c,
 'simulation_enabled',exists(select from cafe_commerce.simulation_opt_ins where organisation_id=c and enabled),
 'review',(select to_jsonb(r) from cafe_commerce.business_reviews r where r.organisation_id=c),
 'profile',(select to_jsonb(p)||jsonb_build_object('gstin_format_only',true) from cafe_commerce.business_profiles p where p.organisation_id=c),
 'subscription',(select to_jsonb(s)||jsonb_build_object('status',case when s.current_period_end<=now() then 'expired' else s.status end) from cafe_commerce.subscriptions s where s.organisation_id=c),
 'purchases',coalesce((select jsonb_agg(to_jsonb(p)-'actor_id'-'request_id' order by created_at desc) from cafe_commerce.purchases p where p.organisation_id=c),'[]'::jsonb))
$$;

create function public.cafe_founder_crm() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform cafe_commerce.require_founder();
 return jsonb_build_object(
 'enquiries',coalesce((select jsonb_agg(to_jsonb(e)-'connection_key' order by created_at desc) from cafe_commerce.enquiries e),'[]'::jsonb),
 'businesses',coalesce((select jsonb_agg(cafe_commerce.details(g.id)||jsonb_build_object('name',g.name,
 'owners',coalesce((select jsonb_agg(u.email) from public.organisation_memberships m join auth.users u on u.id=m.user_id
 where m.organisation_id=g.id and m.active and m.role='owner'),'[]'::jsonb)) order by g.name) from public.organisations g where g.active),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(to_jsonb(a) order by created_at desc) from (select * from cafe_commerce.audit_events order by created_at desc limit 50) a),'[]'::jsonb));
end $$;

create function public.cafe_owner_subscription(c uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.verified_actor(); orgs jsonb;
begin
 perform cafe_private.mfa();
 select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name) order by g.name,g.id) into orgs
 from public.organisations g join public.organisation_memberships m on m.organisation_id=g.id
 where m.user_id=u and m.role='owner' and m.active and g.active;
 c:=coalesce(c,(orgs->0->>'id')::uuid);
 perform cafe_private.assert_access(c,null,true);
 return cafe_commerce.details(c)||jsonb_build_object('organisations',orgs,'organisation',(select jsonb_build_object('id',id,'name',name) from public.organisations where id=c),
 'plans',(select jsonb_agg(to_jsonb(p) order by monthly_paise) from cafe_commerce.plans p));
end $$;

create function public.cafe_business_profile_save(c uuid,legal_name text,contact_email text,contact_phone text,gstin text,address text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,true); g text:=nullif(upper(trim(gstin)),'');
begin
 if legal_name is null or length(trim(legal_name)) not between 1 and 120 then raise exception 'Enter a legal business name up to 120 characters.'; end if;
 perform cafe_commerce.check_contact(trim(contact_email),trim(contact_phone));
 if length(address)>400 then raise exception 'Check your address.'; end if;
 if g is not null and g !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[A-Z0-9]$' then raise exception 'Enter GSTIN in the 15-character format or leave it blank. Format checking does not verify it with GST records.'; end if;
 insert into cafe_commerce.business_profiles(organisation_id,legal_name,contact_email,contact_phone,gstin,address,updated_by)
 values(c,trim(legal_name),lower(trim(contact_email)),trim(contact_phone),g,trim(address),u)
 on conflict(organisation_id) do update set legal_name=excluded.legal_name, contact_email=excluded.contact_email,
 contact_phone=excluded.contact_phone,gstin=excluded.gstin,address=excluded.address,updated_by=u,updated_at=clock_timestamp();
 delete from cafe_commerce.business_reviews where organisation_id=c;
 insert into cafe_commerce.audit_events(action,organisation_id) values('business_profile_saved',c);
 return jsonb_build_object('gstin',g);
end $$;

create function public.cafe_founder_enquiry_update(eid uuid,new_status text,note text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform cafe_commerce.require_founder();
 if length(note)>600 then raise exception 'Shorten your note.'; end if;
 update cafe_commerce.enquiries set status=new_status,status_note=trim(note) where id=eid;
 if not found then raise exception 'Enquiry unavailable.'; end if;
 insert into cafe_commerce.audit_events(action,entity_id) values('enquiry_updated',eid);
 return jsonb_build_object('status',new_status);
end $$;

create function public.cafe_founder_business_review(c uuid,new_status text,note text,profile_version timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform cafe_commerce.require_founder();
 if length(note)>600 then raise exception 'Shorten your note.'; end if;
 perform 1 from cafe_commerce.business_profiles where organisation_id=c and (profile_version is null or updated_at=profile_version) for update;
 if not found then raise exception 'Profile changed. Refresh before reviewing.'; end if;
 insert into cafe_commerce.business_reviews(organisation_id,status,notes,updated_by) values(c,new_status,trim(note),auth.uid())
 on conflict(organisation_id) do update set status=excluded.status,notes=excluded.notes,updated_by=auth.uid(),updated_at=now();
 insert into cafe_commerce.audit_events(action,organisation_id) values('business_reviewed',c);
 return jsonb_build_object('status',new_status);
end $$;

create function public.cafe_founder_simulation_opt_in(c uuid,enabled boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform cafe_commerce.require_founder();
 insert into cafe_commerce.simulation_opt_ins(organisation_id,enabled,updated_by) values(c,enabled,auth.uid())
 on conflict(organisation_id) do update set enabled=excluded.enabled,updated_by=auth.uid();
 insert into cafe_commerce.audit_events(action,organisation_id) values('simulation_opt_in_changed',c);
 return jsonb_build_object('enabled',enabled);
end $$;

create function public.cafe_subscription_purchase(c uuid,plan_code text,request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,true);
 plan cafe_commerce.plans; receipt cafe_commerce.purchases;
 replay boolean; period_end timestamptz:=now()+interval '1 month';
begin
 perform 1 from cafe_commerce.simulation_opt_ins s where s.organisation_id=c and s.enabled for update;
 if not found then raise exception 'Local simulation is not enabled for this business.'; end if;
 select * into receipt from cafe_commerce.purchases p where p.organisation_id=c and p.request_id=$3;
 replay:=found;
 if replay then
  if receipt.actor_id<>u or receipt.plan_code is distinct from $2 then raise exception 'REQUEST_CONFLICT'; end if;
 else
  select * into plan from cafe_commerce.plans p where p.code=$2;
  if not found then raise exception 'That plan is unavailable.'; end if;
  if not exists(select from cafe_commerce.business_profiles where organisation_id=c) then raise exception 'Save your business details first.'; end if;
  if exists(select from cafe_commerce.subscriptions s where s.organisation_id=c and s.status='active' and s.current_period_end>now()) then raise exception 'Cancel the active simulated plan before starting another.'; end if;
  insert into cafe_commerce.purchases(organisation_id,plan_code,plan_name,amount_paise,currency,status,period_start,period_end,request_id,actor_id)
   values(c,plan.code,plan.name,plan.monthly_paise,'INR','simulated',now(),period_end,$3,u) returning * into receipt;
  insert into cafe_commerce.subscriptions(organisation_id,plan_code,amount_paise,status,started_at,current_period_end)
   values(c,plan.code,plan.monthly_paise,'active',now(),period_end)
   on conflict(organisation_id) do update set plan_code=excluded.plan_code, amount_paise=excluded.amount_paise,status='active',
   started_at=now(),current_period_end=excluded.current_period_end,updated_at=now();
  insert into cafe_commerce.audit_events(action,entity_id,organisation_id) values('purchase_simulated',receipt.id,c);
 end if;
 return jsonb_build_object('purchase',jsonb_build_object('id',receipt.id,'simulation',true,'amount_paise',receipt.amount_paise),'replayed',replay);
end $$;

create function cafe_commerce.change_status(c uuid,target text) returns jsonb language plpgsql set search_path='' as $$
declare previous text;
begin
 perform cafe_private.assert_access(c,null,true);
 perform 1 from cafe_commerce.simulation_opt_ins s where s.organisation_id=c and s.enabled for update;
 if not found and target='active' then raise exception 'Local simulation is not enabled for this business.'; end if;
 select status into previous from cafe_commerce.subscriptions where organisation_id=c and current_period_end>now() for update;
 if not found then raise exception 'No current subscription.';end if;
 if previous<>target then
  update cafe_commerce.subscriptions set status=target,updated_at=now() where organisation_id=c;
  insert into cafe_commerce.audit_events(action,organisation_id) values('subscription_'||target,c);
 end if;
 return jsonb_build_object('status',target);
end $$;
create function public.cafe_subscription_cancel(c uuid) returns jsonb language sql security definer set search_path='' as $$
 select cafe_commerce.change_status(c,'cancelled')
$$;
create function public.cafe_subscription_reactivate(c uuid) returns jsonb language sql security definer set search_path='' as $$
 select cafe_commerce.change_status(c,'active')
$$;

revoke all on all functions in schema cafe_commerce from public,anon,authenticated;
revoke all on function public.cafe_operator_manage_founder(text,boolean) from public,anon,authenticated;
grant execute on function public.cafe_operator_manage_founder(text,boolean) to service_role;
revoke all on function public.cafe_submit_enquiry(text,text,text,text,text,text,text) from public;
grant execute on function public.cafe_submit_enquiry(text,text,text,text,text,text,text) to anon,authenticated;
revoke all on function public.cafe_owner_subscription(uuid) from public,anon;
grant execute on function public.cafe_owner_subscription(uuid) to authenticated;
revoke all on function public.cafe_business_profile_save(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.cafe_business_profile_save(uuid,text,text,text,text,text) to authenticated;
revoke all on function public.cafe_subscription_purchase(uuid,text,uuid) from public,anon;
grant execute on function public.cafe_subscription_purchase(uuid,text,uuid) to authenticated;
revoke all on function public.cafe_subscription_cancel(uuid) from public,anon;
grant execute on function public.cafe_subscription_cancel(uuid) to authenticated;
revoke all on function public.cafe_subscription_reactivate(uuid) from public,anon;
grant execute on function public.cafe_subscription_reactivate(uuid) to authenticated;
revoke all on function public.cafe_founder_crm() from public,anon;
grant execute on function public.cafe_founder_crm() to authenticated;
revoke all on function public.cafe_founder_enquiry_update(uuid,text,text) from public,anon;
grant execute on function public.cafe_founder_enquiry_update(uuid,text,text) to authenticated;
revoke all on function public.cafe_founder_business_review(uuid,text,text,timestamptz) from public,anon;
grant execute on function public.cafe_founder_business_review(uuid,text,text,timestamptz) to authenticated;
revoke all on function public.cafe_founder_simulation_opt_in(uuid,boolean) from public,anon;
grant execute on function public.cafe_founder_simulation_opt_in(uuid,boolean) to authenticated;
