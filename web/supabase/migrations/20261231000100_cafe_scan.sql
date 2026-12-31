-- A café's printed code shares only its current menu. Loyalty stays behind cafe_portal.
create function public.cafe_scan_menu(c uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', g.name,
    'menu', cafe_private.menu_catalog(g.id, false),
    'photo', replace(encode(p.jpeg, 'base64'), E'\n', '')
  )
  from public.organisations g
  left join cafe_private.menu_photos p on p.organisation_id = g.id
  where g.id = c and g.active and g.ready
$$;

revoke all on function public.cafe_scan_menu(uuid) from public;
grant execute on function public.cafe_scan_menu(uuid) to anon, authenticated;
