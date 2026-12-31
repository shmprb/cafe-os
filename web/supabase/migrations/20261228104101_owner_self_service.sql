-- Self-service workspace creation for verified owners. Retain historical invitation records.
revoke execute on function public.cafe_issue_owner_invite(text) from service_role;
revoke execute on function public.cafe_open_workspace(text,text,text,text,integer) from authenticated;

create function public.cafe_open_workspace(cafe_name text, outlet_name text, mode text, rate integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := cafe_private.verified_actor();
  workspace_id uuid;
begin
  perform cafe_private.mfa();
  -- Serialize retries with the existing membership check in the private function.
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  select m.organisation_id into workspace_id
  from public.organisation_memberships m
  where m.user_id=actor and m.role='owner' and m.active;
  if workspace_id is not null then
    return workspace_id;
  end if;

  workspace_id := cafe_private.cafe_open_workspace(cafe_name, outlet_name);
  update public.outlets set numbering=mode where organisation_id=workspace_id;
  update public.organisations set points_per_hundred=rate where id=workspace_id;
  return workspace_id;
end $$;

revoke execute on function public.cafe_open_workspace(text,text,text,integer) from public,anon;
grant execute on function public.cafe_open_workspace(text,text,text,integer) to authenticated;
