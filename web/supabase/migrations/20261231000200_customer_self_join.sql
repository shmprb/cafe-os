-- Only an authenticated, confirmed email can enrol. A mobile number alone
-- never grants access to an existing customer's account.
create function public.cafe_join_loyalty(c uuid, p_name text, p_phone text, agree boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  u uuid := cafe_private.verified_actor();
  k uuid;
  outlet uuid;
begin
  if agree is not true or coalesce(length(btrim(p_name)), 0) not between 1 and 100 then
    raise exception 'Confirm your name and agreement to join.';
  end if;
  perform cafe_private.check_contact_lookup(u, p_phone);
  -- Serialize retries by account and use the same phone lock as checkout.
  perform pg_advisory_xact_lock(hashtextextended(c::text || u::text, 3));
  perform pg_advisory_xact_lock(hashtextextended(c::text || p_phone, 2));
  select o.id into outlet from public.outlets o
    join public.organisations g on g.id = o.organisation_id
    where g.id = c and g.active and g.ready and o.active
    order by o.name, o.id limit 1;
  if outlet is null then raise exception 'This café is unavailable for enrolment.'; end if;

  if exists (select from cafe_private.customer_portal_links where organisation_id = c and user_id = u) then
    return c;
  end if;
  select customer_id into k from cafe_private.customer_contacts where organisation_id = c and phone = p_phone;
  if k is null then
    insert into public.customers(organisation_id, registration_outlet_id, display_name)
      values(c, outlet, btrim(p_name)) returning id into k;
    insert into cafe_private.customer_contacts values(c, k, p_phone);
    insert into public.loyalty_accounts values(c, k);
    insert into cafe_private.customer_consent_events(organisation_id, customer_id, actor, action)
      values(c, k, u, 'join');
    perform cafe_private.log_event(c, 'customer_registered', k, outlet);
  else
    -- A checkout enrolment can be claimed only by the email recorded for it.
    update cafe_private.customer_portal_invites i set used_by = u
      where i.organisation_id = c and i.customer_id = k and i.used_by is null
        and i.expires_at > now() and i.email = (select lower(email) from auth.users where id = u)
        and exists (select from public.customers x where x.organisation_id = c and x.id = k and x.active)
        and not exists (select from cafe_private.customer_portal_links l where l.organisation_id = c and l.customer_id = k);
    if not found then raise exception 'CUSTOMER_JOIN_UNAVAILABLE'; end if;
  end if;
  insert into cafe_private.customer_portal_links(organisation_id, customer_id, user_id) values(c, k, u);
  perform cafe_private.log_event(c, 'portal_linked', k);
  return c;
end $$;

revoke all on function public.cafe_join_loyalty(uuid,text,text,boolean) from public, anon;
grant execute on function public.cafe_join_loyalty(uuid,text,text,boolean) to authenticated;
