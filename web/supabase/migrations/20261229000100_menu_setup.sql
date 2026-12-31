create table cafe_private.menu_photos (
  organisation_id uuid primary key references public.organisations(id),
  jpeg bytea not null check (octet_length(jpeg) between 4 and 1125000
    and substring(jpeg from 1 for 3) = decode('ffd8ff', 'hex')
    and substring(jpeg from octet_length(jpeg)-1) = decode('ffd9', 'hex'))
);
alter table cafe_private.menu_photos enable row level security;
revoke all on cafe_private.menu_photos from public, anon, authenticated;

create function public.cafe_menu_photo(c uuid) returns text
language plpgsql security definer set search_path='' as $$
begin
  perform cafe_private.assert_access(c, null, true);
  return (select replace(encode(jpeg, 'base64'), E'\n', '')
          from cafe_private.menu_photos where organisation_id = c);
end $$;

-- Save the whole menu and open the workspace in one transaction.
create function public.cafe_setup_menu(c uuid, items jsonb, photo text, req uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := cafe_private.assert_access(c, null, true);
  entry jsonb;
  saved uuid;
  already_live boolean;
  payload jsonb;
begin
  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 200
     or (jsonb_array_length(items) = 0 and photo is null)
     or length(photo) > 1500000 then
    raise exception 'Upload a menu photo or enter up to 200 items with prices.';
  end if;
  select ready into already_live from public.organisations where id = c for update;
  payload := jsonb_build_array('setup_menu', items, md5(photo));
  saved := cafe_private.retry(c, req, payload);
  if saved is not null then return saved; end if;
  if already_live then raise exception 'This restaurant is already live. Refresh to open your workspace.'; end if;

  if photo is not null then
    insert into cafe_private.menu_photos values (c, decode(photo, 'base64'));
  end if;
  for entry in select value from jsonb_array_elements(items) loop
    perform public.cafe_menu_manage(c, 'save', item_name => entry->>'name',
      category => 'Menu', price => (entry->>'price')::bigint, req => gen_random_uuid());
  end loop;
  update public.organisations set ready = true where id = c;
  insert into cafe_private.operation_requests values (c, req, actor, payload, c);
  perform cafe_private.log_event(c, 'menu_setup', c, null, req,
    jsonb_build_object('items', jsonb_array_length(items), 'photo', photo is not null));
  return c;
end $$;

revoke all on function public.cafe_setup_menu(uuid,jsonb,text,uuid), public.cafe_menu_photo(uuid) from public, anon;
grant execute on function public.cafe_setup_menu(uuid,jsonb,text,uuid), public.cafe_menu_photo(uuid) to authenticated;
