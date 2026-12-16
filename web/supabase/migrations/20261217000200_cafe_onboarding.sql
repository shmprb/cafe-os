create schema cafe_private;
revoke all on schema cafe_private from public, anon, authenticated;

alter table public.organisations
  add column points_per_hundred smallint not null default 10 check (points_per_hundred between 0 and 30);

create table public.cafe_audit_events (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id),
  actor_id uuid not null,
  action text not null,
  subject_id uuid not null,
  details jsonb not null default '{}',
  occurred_at timestamptz not null default now()
);
create index cafe_audit_recent on public.cafe_audit_events (organisation_id, occurred_at desc);
alter table public.cafe_audit_events enable row level security;
revoke all on public.cafe_audit_events from public, anon, authenticated;
grant select on public.cafe_audit_events to authenticated;
create policy "Owners read their café audit history"
  on public.cafe_audit_events for select to authenticated
  using (exists (select 1 from public.organisation_memberships m
    where m.organisation_id = cafe_audit_events.organisation_id and m.role = 'owner'
      and m.user_id = (select auth.uid()) and m.active));

create table cafe_private.staff_invites (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null,
  outlet_id uuid not null,
  email text not null,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours',
  accepted_by uuid,
  revoked_at timestamptz,
  foreign key (organisation_id, outlet_id) references public.outlets(organisation_id, id)
);
alter table cafe_private.staff_invites enable row level security;
create index cafe_staff_invite_email on cafe_private.staff_invites (organisation_id, email, created_at desc);

create function cafe_private.verified_actor()
returns uuid language plpgsql stable set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if not exists (select 1 from auth.users where id = actor and email_confirmed_at is not null) then
    raise exception 'Sign in with a confirmed email address.' using errcode = '42501';
  end if;
  return actor;
end
$$;

create function cafe_private.assert_access(p_cafe uuid, p_outlet uuid, p_owner boolean)
returns uuid language plpgsql stable set search_path = '' as $$
declare actor uuid := cafe_private.verified_actor();
begin
  if not exists (
    select 1 from public.organisation_memberships m
    where m.organisation_id = p_cafe and m.user_id = actor and m.active
      and (not p_owner or m.role = 'owner')
      and (p_outlet is null or (
        exists (select 1 from public.outlets o where o.organisation_id = p_cafe and o.id = p_outlet)
        and (m.role = 'owner' or exists (
          select 1 from public.outlet_assignments a
          where a.organisation_id = p_cafe and a.user_id = actor and a.outlet_id = p_outlet
        ))
      ))
  ) then
    raise exception 'You do not have access to this café or outlet.' using errcode = '42501';
  end if;
  return actor;
end
$$;

create function public.cafe_open_workspace(p_name text, p_outlet_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := cafe_private.verified_actor();
declare cafe uuid;
declare first_outlet uuid;
begin
  if coalesce(length(btrim(p_name)), 0) not between 1 and 100
    or coalesce(length(btrim(p_outlet_name)), 0) not between 1 and 100 then
    raise exception 'Enter a café name and an outlet name, each up to 100 characters.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  if exists (select 1 from public.organisation_memberships where user_id = actor and active) then
    raise exception 'This account already belongs to a café.';
  end if;
  insert into public.organisations (name) values (btrim(p_name)) returning id into cafe;
  insert into public.outlets (organisation_id, name) values (cafe, btrim(p_outlet_name))
    returning id into first_outlet;
  insert into public.organisation_memberships (organisation_id, user_id, role)
    values (cafe, actor, 'owner');
  insert into public.cafe_audit_events (organisation_id, actor_id, action, subject_id)
    values (cafe, actor, 'workspace_opened', first_outlet);
  return cafe;
end
$$;

create function public.cafe_invite_staff(p_cafe uuid, p_outlet uuid, p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare actor uuid := cafe_private.assert_access(p_cafe, p_outlet, true);
declare email_address text := lower(btrim(p_email));
declare invite_code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
declare invite_id uuid;
begin
  if p_outlet is null or coalesce(length(email_address), 0) not between 3 and 254
    or email_address !~ '^[^ @]+@[^ @]+\.[^ @]+$' then
    raise exception 'Enter a staff email address and select an outlet.';
  end if;
  perform 1 from public.organisations where id = p_cafe for update;
  perform cafe_private.assert_access(p_cafe, p_outlet, true);
  if (select count(*) from cafe_private.staff_invites
    where organisation_id = p_cafe and created_at >= now() - interval '1 hour') >= 20 then
    raise exception 'The café has reached its hourly invitation limit.';
  end if;
  update cafe_private.staff_invites set revoked_at = now()
    where organisation_id = p_cafe and email = email_address and accepted_by is null and revoked_at is null;
  insert into cafe_private.staff_invites (organisation_id, outlet_id, email, token_hash)
    values (p_cafe, p_outlet, email_address, sha256(convert_to(invite_code, 'UTF8'))) returning id into invite_id;
  insert into public.cafe_audit_events (organisation_id, actor_id, action, subject_id)
    values (p_cafe, actor, 'staff_invited', invite_id);
  return invite_code;
end
$$;

create function public.cafe_accept_invite(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := cafe_private.verified_actor();
declare email_address text;
declare invitation cafe_private.staff_invites;
declare cafe uuid;
declare invite_digest bytea;
begin
  if coalesce(p_code, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Enter a valid invitation code.';
  end if;
  invite_digest := sha256(convert_to(p_code, 'UTF8'));
  select lower(email) into email_address from auth.users where id = actor;
  select organisation_id into cafe from cafe_private.staff_invites where token_hash = invite_digest;
  if cafe is null then raise exception 'This invitation is unavailable for your account.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  perform 1 from public.organisations where id = cafe for update;
  select * into invitation from cafe_private.staff_invites where token_hash = invite_digest for update;
  if invitation.email is distinct from email_address or invitation.revoked_at is not null
    or (invitation.accepted_by is not null and invitation.accepted_by <> actor)
    or invitation.expires_at <= now() then
    raise exception 'This invitation is unavailable for your account.';
  end if;
  if invitation.accepted_by = actor and exists (select 1 from public.organisation_memberships
      where organisation_id = cafe and user_id = actor and role = 'staff' and active) then
    return cafe;
  end if;
  if invitation.accepted_by is not null then raise exception 'This invitation has already been used.'; end if;
  if exists (select 1 from public.organisation_memberships
      where user_id = actor and active) then
    raise exception 'This account already belongs to a café.';
  end if;

  insert into public.organisation_memberships (organisation_id, user_id, role)
    values (cafe, actor, 'staff')
    on conflict (organisation_id, user_id) do update set active = true
    where public.organisation_memberships.role = 'staff';
  if not found then raise exception 'This invitation cannot change an owner''s role.'; end if;
  insert into public.outlet_assignments (organisation_id, outlet_id, user_id)
    values (cafe, invitation.outlet_id, actor) on conflict do nothing;
  update cafe_private.staff_invites set accepted_by = actor where id = invitation.id;
  insert into public.cafe_audit_events (organisation_id, actor_id, action, subject_id)
    values (cafe, actor, 'staff_joined', invitation.id);
  return cafe;
end
$$;

create function public.cafe_staff_list(p_cafe uuid)
returns table (user_id uuid, email text, outlet_names text[]) language plpgsql stable
security definer set search_path = '' as $$
begin
  perform cafe_private.assert_access(p_cafe, null, true);
  return query
    select u.id, u.email::text,
      coalesce(array_agg(o.name order by o.name) filter (where o.id is not null), '{}'::text[])
    from public.organisation_memberships m
      join auth.users u on u.id = m.user_id
      left join public.outlet_assignments a on a.organisation_id = m.organisation_id and a.user_id = m.user_id
      left join public.outlets o on o.organisation_id = a.organisation_id and o.id = a.outlet_id
    where m.organisation_id = p_cafe and m.role = 'staff' and m.active
    group by u.id, u.email order by u.email;
end
$$;

create function public.cafe_revoke_staff(p_cafe uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := cafe_private.assert_access(p_cafe, null, true);
begin
  perform 1 from public.organisations where id = p_cafe for update;
  perform cafe_private.assert_access(p_cafe, null, true);
  update public.organisation_memberships set active = false
    where organisation_id = p_cafe and user_id = p_user and role = 'staff' and active;
  if not found then raise exception 'Choose an active staff member.'; end if;
  delete from public.outlet_assignments where organisation_id = p_cafe and user_id = p_user;
  update cafe_private.staff_invites set revoked_at = now()
    where organisation_id = p_cafe and email = (select lower(email) from auth.users where id = p_user)
      and accepted_by is null and revoked_at is null;
  insert into public.cafe_audit_events (organisation_id, actor_id, action, subject_id)
    values (p_cafe, actor, 'staff_revoked', p_user);
end
$$;

create function public.cafe_set_earn_rate(p_cafe uuid, p_rate integer)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := cafe_private.assert_access(p_cafe, null, true);
begin
  if p_rate is null or p_rate not between 0 and 30 then raise exception 'Enter a rate from 0 to 30.'; end if;
  update public.organisations set points_per_hundred = p_rate where id = p_cafe;
  insert into public.cafe_audit_events (organisation_id, actor_id, action, subject_id, details)
    values (p_cafe, actor, 'earn_rate_changed', p_cafe, jsonb_build_object('points_per_hundred', p_rate));
end
$$;

revoke execute on function public.cafe_open_workspace(text, text), public.cafe_invite_staff(uuid, uuid, text),
  public.cafe_accept_invite(text), public.cafe_staff_list(uuid), public.cafe_revoke_staff(uuid, uuid),
  public.cafe_set_earn_rate(uuid, integer) from public, anon, authenticated;
grant execute on function public.cafe_open_workspace(text, text), public.cafe_invite_staff(uuid, uuid, text),
  public.cafe_accept_invite(text), public.cafe_staff_list(uuid), public.cafe_revoke_staff(uuid, uuid),
  public.cafe_set_earn_rate(uuid, integer) to authenticated;

