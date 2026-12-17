-- Permissions and invitations. All privileged operations derive the actor from Auth.
alter table public.organisations add column active boolean not null default true,
 add column ready boolean not null default false;
alter table public.outlets add column active boolean not null default true,
 add column numbering text not null default 'unique' check(numbering in ('unique','daily')),
 add column timezone text not null default 'Asia/Kolkata' check(timezone='Asia/Kolkata');
alter table public.customers add column active boolean not null default true;
alter table public.cafe_audit_events add column outlet_id uuid, add column request_id uuid,
 add foreign key(organisation_id,outlet_id) references public.outlets(organisation_id,id);
create table cafe_private.owner_invites(
 id uuid primary key default gen_random_uuid(), email text not null, token_hash bytea unique not null,
 expires_at timestamptz not null default now()+interval '48 hours', used_by uuid,
 revoked_at timestamptz);
alter table cafe_private.owner_invites enable row level security;
revoke all on all tables in schema cafe_private from public,anon,authenticated;
drop policy "Members read customers from visible outlets" on public.customers;
drop policy "Members read sales at accessible outlets" on public.loyalty_sales;
drop policy "Members read reversals for visible sales" on public.loyalty_reversals;
revoke select on public.loyalty_sales,public.loyalty_reversals from authenticated;
create policy "Owner directory" on public.customers for select to authenticated using (
 exists(select from public.organisation_memberships m where m.organisation_id=customers.organisation_id and m.role='owner' and m.active and m.user_id=(select auth.uid())));
alter policy "Owners read all own outlets and staff read assigned outlets" on public.outlets using(
 exists (select from public.organisation_memberships m where m.user_id=(select auth.uid())
 and m.organisation_id=outlets.organisation_id and m.active and (m.role='owner' or (outlets.active and exists(
 select from public.outlet_assignments a where a.organisation_id=m.organisation_id and a.outlet_id=outlets.id and a.user_id=m.user_id)))));
create or replace function cafe_private.verified_actor() returns uuid language plpgsql stable set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if not exists(select from auth.users a join auth.sessions s on s.user_id=a.id
  where a.id=u and a.email_confirmed_at is not null and s.id=(auth.jwt()->>'session_id')::uuid
  and (s.not_after is null or s.not_after>now()) and (a.banned_until is null or a.banned_until<=now()))
 then raise exception 'Sign in again with your confirmed email.' using errcode='42501'; end if;
 return u;
end $$;
create function cafe_private.mfa() returns void language plpgsql stable set search_path='' as $$
begin
 if auth.jwt()->>'aal' is distinct from 'aal2' then raise exception 'MFA_REQUIRED' using errcode='42501'; end if;
end $$;
create or replace function cafe_private.assert_access(p_cafe uuid,p_outlet uuid,p_owner boolean)
returns uuid language plpgsql stable set search_path='' as $$
declare u uuid:=cafe_private.verified_actor();
begin
 if not exists(select from public.organisation_memberships m join public.organisations g on m.organisation_id=g.id
 where m.user_id=u and m.organisation_id=p_cafe and m.active and g.active and (not p_owner or m.role='owner')
 and (p_outlet is null or exists(select from public.outlets o where o.organisation_id=p_cafe and o.id=p_outlet
 and o.active and (m.role='owner' or exists(select from public.outlet_assignments a where a.organisation_id=p_cafe and a.user_id=u and a.outlet_id=p_outlet)))))
 then raise exception 'Access to this café or outlet is unavailable.' using errcode='42501'; end if;
 if p_owner then perform cafe_private.mfa(); end if;
 return u;
end $$;

create function cafe_private.log_event(c uuid,action_name text,target uuid,o uuid default null,r uuid default null,info jsonb default '{}')
returns void language sql set search_path='' as $$
 insert into public.cafe_audit_events(organisation_id,actor_id,action,subject_id,outlet_id,request_id,details)
 values(c,auth.uid(),action_name,target,o,r,info)
$$;
-- Old entry points must never bypass the new rules.
alter function public.cafe_open_workspace(text,text) set schema cafe_private;
alter function public.cafe_record_loyalty_sale(uuid,uuid,uuid,uuid,text,bigint,bigint,integer) set schema cafe_private;
alter function public.cafe_reverse_loyalty_sale(uuid,uuid,text) set schema cafe_private;
alter function public.cafe_register_loyalty_customer(uuid,uuid,text,text) set schema cafe_private;
alter function public.cafe_find_loyalty_customer(uuid,uuid,text) set schema cafe_private;
alter function public.cafe_set_earn_rate(uuid,integer) set schema cafe_private;
alter function public.cafe_accept_invite(text) set schema cafe_private;
revoke execute on all functions in schema cafe_private from public,anon,authenticated;
create function public.cafe_issue_owner_invite(email_address text) returns text language plpgsql security definer set search_path='' as $$
declare code text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
 email_address:=lower(btrim(email_address));
 if email_address !~ '^[^ @]+@[^ @]+\.[^ @]+$' then raise exception 'Invalid email'; end if;
 perform pg_advisory_xact_lock(hashtextextended(email_address,1));
 update cafe_private.owner_invites set revoked_at=now() where email=email_address and used_by is null;
 insert into cafe_private.owner_invites(email,token_hash) values(email_address,sha256(convert_to(code,'UTF8')));
 return code;
end $$;
revoke execute on function public.cafe_issue_owner_invite(text) from public,anon,authenticated;
grant execute on function public.cafe_issue_owner_invite(text) to service_role;

create function public.cafe_open_workspace(code text,cafe_name text,outlet_name text,mode text,rate integer) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.verified_actor(); i cafe_private.owner_invites; c uuid;
begin
 perform cafe_private.mfa();
 select * into i from cafe_private.owner_invites where token_hash=sha256(convert_to(code,'UTF8')) for update;
 if not found or i.used_by is not null or i.expires_at<=now() or i.revoked_at is not null
 or i.email is distinct from (select lower(email) from auth.users where id=u) then raise exception 'Invitation unavailable for this account.'; end if;
 c:=cafe_private.cafe_open_workspace(cafe_name,outlet_name);
 update public.outlets set numbering=mode where organisation_id=c;
 update public.organisations set points_per_hundred=rate where id=c;
 update cafe_private.owner_invites set used_by=u where id=i.id;
 return c;
end $$;
create function public.cafe_accept_invite(p_code text) returns uuid language plpgsql security definer set search_path='' as $$
declare c uuid;
begin
 c:=cafe_private.cafe_accept_invite(p_code);
 if not exists(select from public.outlets o join public.outlet_assignments a on a.outlet_id=o.id and a.organisation_id=o.organisation_id
 where o.active and a.user_id=auth.uid() and o.organisation_id=c) then raise exception 'Ask the owner to assign an active outlet.'; end if;
 return c;
end $$;
create function public.cafe_manage_team(c uuid,op text,target uuid default null,assignments uuid[] default null,
 outlet_name text default null,mode text default null,enabled boolean default true)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 perform cafe_private.assert_access(c,null,true);
 perform 1 from public.organisations where id=c for update;
 perform cafe_private.assert_access(c,null,true);
 if op='assign' then
  if coalesce(cardinality(assignments),0)=0 or (select count(*) from public.outlets where organisation_id=c and active and id=any(assignments))<>cardinality(assignments)
  or not exists(select from public.organisation_memberships where organisation_id=c and user_id=target and active and role='staff') then raise exception 'Choose active staff and one or more outlets.'; end if;
  delete from public.outlet_assignments where organisation_id=c and user_id=target;
  insert into public.outlet_assignments select c,unnest(assignments),target;
 elsif op='cancel_invite' then
  update cafe_private.staff_invites set revoked_at=now() where organisation_id=c and id=target and accepted_by is null and revoked_at is null;
  if not found then raise exception 'Invitation unavailable.'; end if;
 elsif op='add_outlet' then
  insert into public.outlets(organisation_id,name,numbering) values(c,btrim(outlet_name),mode) returning id into target;
 elsif op='edit_outlet' then
  if not enabled and not exists(select from public.outlets where organisation_id=c and active and id<>target) then raise exception 'Keep one active outlet.'; end if;
  if exists(select from public.loyalty_sales s join public.outlets o on o.id=s.outlet_id where s.organisation_id=c and s.outlet_id=target and o.numbering<>mode) then raise exception 'Receipt format is locked after the first sale.'; end if;
  update public.outlets set name=btrim(outlet_name),numbering=mode,active=enabled where id=target and organisation_id=c;
  if not found then raise exception 'Outlet unavailable.'; end if;
 else raise exception 'Unknown team operation.'; end if;
 perform cafe_private.log_event(c,op,target,null,null,jsonb_strip_nulls(jsonb_build_object('assignments',assignments,'mode',mode,'active',enabled)));
 return target;
end $$;

create function public.cafe_team(c uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform cafe_private.assert_access(c,null,true);
 return jsonb_build_object('staff',coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'email',s.email,'outlets',
 array(select a.outlet_id from public.outlet_assignments a where a.user_id=s.user_id and a.organisation_id=c))) from public.cafe_staff_list(c) s),'[]'),
 'invites',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'outlet',i.outlet_id,'expires',i.expires_at))
 from cafe_private.staff_invites i where i.organisation_id=c and i.accepted_by is null and i.revoked_at is null and i.expires_at>now()),'[]'));
end $$;
revoke execute on function public.cafe_team(uuid),public.cafe_open_workspace(text,text,text,text,integer),public.cafe_accept_invite(text),public.cafe_manage_team(uuid,text,uuid,uuid[],text,text,boolean) from public,anon;
grant execute on function public.cafe_team(uuid),public.cafe_open_workspace(text,text,text,text,integer),public.cafe_accept_invite(text),public.cafe_manage_team(uuid,text,uuid,uuid[],text,text,boolean) to authenticated;
