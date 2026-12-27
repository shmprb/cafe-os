-- Adding a menu item, a reward, a table or an outlet now carries a submission id, as orders and sales do. When the reply
-- is lost and the person presses save again, the same request gives back the record it already made. Without an id a repeat
-- could not be told apart from a second record, so an add without one is refused.
drop function public.cafe_menu_manage(uuid,text,uuid,text,text,text,bigint,boolean);
drop function public.cafe_reward(uuid,text,uuid,text,text,integer,bigint);
drop function public.cafe_manage_table(uuid,text,uuid,uuid,text);
drop function public.cafe_manage_team(uuid,text,uuid,uuid[],text,text,boolean);

create function public.cafe_menu_manage(c uuid,op text,target uuid default null,item_name text default null,description text default null,category text default null,price bigint default null,enabled boolean default true,req uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,true); clean_name text:=btrim(coalesce(item_name,'')); clean_desc text:=btrim(coalesce(description,''));
 clean_cat text:=coalesce(nullif(btrim(coalesce(category,'')),''),'Drinks'); payload jsonb; tid uuid;
begin
 perform 1 from public.organisations where id=c for update;
 if op='save' then
  if length(clean_name) not between 1 and 100 then raise exception 'Enter a menu item name up to 100 characters.'; end if;
  if length(clean_desc)>240 then raise exception 'Keep the description under 240 characters.'; end if;
  if length(clean_cat) not between 1 and 40 then raise exception 'Enter a category up to 40 characters.'; end if;
  if price is null or price not between 100 and 100000000 then raise exception 'Enter a menu price between ₹1 and ₹10,00,000.'; end if;
  if target is null then
   payload:=jsonb_build_array('menu_item',clean_name,clean_desc,clean_cat,price,coalesce(enabled,true));
   tid:=cafe_private.retry(c,req,payload);
   if tid is not null then return tid; end if;
   insert into public.menu_items(organisation_id,name,description,category,price_paise,active) values(c,clean_name,clean_desc,clean_cat,price,coalesce(enabled,true)) returning id into tid;
   insert into cafe_private.operation_requests values(c,req,u,payload,tid);
  else
   update public.menu_items set name=clean_name,description=clean_desc,category=clean_cat,price_paise=price,active=coalesce(enabled,true),updated_at=now()
    where organisation_id=c and id=target returning id into tid;
   if tid is null then raise exception 'Menu item unavailable.'; end if;
  end if;
  perform cafe_private.log_event(c,'menu_saved',tid,null,req,jsonb_build_object('name',clean_name,'price',price));
  return tid;
 elsif op in ('pause','resume') then
  update public.menu_items set active=(op='resume'),updated_at=now() where organisation_id=c and id=target returning id into tid;
  if tid is null then raise exception 'Menu item unavailable.'; end if;
  perform cafe_private.log_event(c,'menu_'||op,tid,null,null,'{}');
  return tid;
 else raise exception 'Unknown menu action.'; end if;
end $$;

create function public.cafe_reward(c uuid,op text,target uuid default null,item_name text default null,serving text default null,price integer default null,min_paise bigint default null,req uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,true); payload jsonb; made uuid; v uuid;
begin
 perform 1 from public.organisations where id=c for update;
 if op='activate' then
  if not exists(select from public.loyalty_rewards where organisation_id=c and active) then raise exception 'Create an active reward first.'; end if;
  update public.organisations set ready=true where id=c; target:=c;
 elsif op='save' then
  if target is null then
   payload:=jsonb_build_array('reward',item_name,btrim(serving),price,min_paise);
   made:=cafe_private.retry(c,req,payload);
   if made is not null then return made; end if;
   insert into public.loyalty_rewards(organisation_id) values(c) returning id into target;
   insert into cafe_private.operation_requests values(c,req,u,payload,target);
  else
   if not exists(select from public.loyalty_rewards where organisation_id=c and id=target) then raise exception 'Reward unavailable.'; end if;
   -- A new version ends the requests customers have not approved yet, so saving the same terms again must not make one.
   if exists(select from public.loyalty_rewards w join public.loyalty_reward_versions t on t.organisation_id=w.organisation_id and t.id=w.current_version
    where w.organisation_id=c and w.id=target and t.item=item_name and t.size=btrim(serving) and t.cost=price and t.minimum=min_paise) then return target; end if;
  end if;
  insert into public.loyalty_reward_versions(organisation_id,reward_id,item,size,cost,minimum,actor)
   values(c,target,item_name,btrim(serving),price,min_paise,u) returning id into v;
  update public.loyalty_rewards set current_version=v where organisation_id=c and id=target;
 elsif op in ('pause','resume') then
  update public.loyalty_rewards set active=(op='resume') where organisation_id=c and id=target;
  if not found then raise exception 'Reward unavailable.';end if;
 else raise exception 'Invalid reward change.';end if;
 perform cafe_private.log_event(c,'reward_'||op,target,null,req,jsonb_build_object('version',v));
 return target;
end $$;

create function public.cafe_manage_table(c uuid,op text,target uuid default null,outlet uuid default null,label text default null,req uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,true); clean text:=btrim(coalesce(label,'')); payload jsonb; o uuid; tid uuid;
begin
 perform 1 from public.organisations where id=c for update;
 if op='add' then
  payload:=jsonb_build_array('table',outlet,clean);
  tid:=cafe_private.retry(c,req,payload);
  if tid is not null then return tid; end if;
  if outlet is null or not exists(select from public.outlets where organisation_id=c and id=outlet and active) then raise exception 'Choose an active outlet.'; end if;
  if length(clean) not between 1 and 30 then raise exception 'Enter a table name up to 30 characters.'; end if;
  if exists(select from public.dining_tables t where t.organisation_id=c and t.outlet_id=outlet and lower(t.label)=lower(clean)) then raise exception 'A table with this name already exists at the outlet.'; end if;
  insert into public.dining_tables(organisation_id,outlet_id,label,token) values(c,outlet,clean,md5(gen_random_uuid()::text||clock_timestamp()::text)) returning id into tid;
  insert into cafe_private.operation_requests values(c,req,u,payload,tid);
  perform cafe_private.log_event(c,'table_added',tid,outlet,req,jsonb_build_object('label',clean));
  return tid;
 elsif op in ('edit','pause','resume') then
  select outlet_id into o from public.dining_tables t where t.organisation_id=c and t.id=target for update;
  if not found then raise exception 'Table unavailable.'; end if;
  if op='edit' then
   if length(clean) not between 1 and 30 then raise exception 'Enter a table name up to 30 characters.'; end if;
   if exists(select from public.dining_tables t where t.organisation_id=c and t.outlet_id=o and lower(t.label)=lower(clean) and t.id<>target) then raise exception 'A table with this name already exists at the outlet.'; end if;
   update public.dining_tables t set label=clean where t.organisation_id=c and t.id=target;
  elsif op='pause' then
   update public.dining_tables t set active=false where t.organisation_id=c and t.id=target;
  else
   update public.dining_tables t set active=true where t.organisation_id=c and t.id=target;
  end if;
  perform cafe_private.log_event(c,'table_'||op,target,o,null,jsonb_build_object('label',clean,'active',op<>'pause'));
  return target;
 else raise exception 'Unknown table action.'; end if;
end $$;

create function public.cafe_manage_team(c uuid,op text,target uuid default null,assignments uuid[] default null,outlet_name text default null,mode text default null,enabled boolean default true,req uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,true); payload jsonb; made uuid;
begin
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
  payload:=jsonb_build_array('outlet',btrim(outlet_name),mode);
  made:=cafe_private.retry(c,req,payload);
  if made is not null then return made; end if;
  insert into public.outlets(organisation_id,name,numbering) values(c,btrim(outlet_name),mode) returning id into target;
  insert into cafe_private.operation_requests values(c,req,u,payload,target);
 elsif op='edit_outlet' then
  if not enabled and not exists(select from public.outlets where organisation_id=c and active and id<>target) then raise exception 'Keep one active outlet.'; end if;
  if exists(select from public.loyalty_sales s join public.outlets o on o.id=s.outlet_id where s.organisation_id=c and s.outlet_id=target and o.numbering<>mode) then raise exception 'Receipt format is locked after the first sale.'; end if;
  update public.outlets set name=btrim(outlet_name),numbering=mode,active=enabled where id=target and organisation_id=c;
  if not found then raise exception 'Outlet unavailable.'; end if;
 else raise exception 'Unknown team operation.'; end if;
 perform cafe_private.log_event(c,op,target,null,req,jsonb_strip_nulls(jsonb_build_object('assignments',assignments,'mode',mode,'active',enabled)));
 return target;
end $$;

revoke all on function public.cafe_menu_manage(uuid,text,uuid,text,text,text,bigint,boolean,uuid),public.cafe_reward(uuid,text,uuid,text,text,integer,bigint,uuid),
 public.cafe_manage_table(uuid,text,uuid,uuid,text,uuid),public.cafe_manage_team(uuid,text,uuid,uuid[],text,text,boolean,uuid) from public,anon;
grant execute on function public.cafe_menu_manage(uuid,text,uuid,text,text,text,bigint,boolean,uuid),public.cafe_reward(uuid,text,uuid,text,text,integer,bigint,uuid),
 public.cafe_manage_table(uuid,text,uuid,uuid,text,uuid),public.cafe_manage_team(uuid,text,uuid,uuid[],text,text,boolean,uuid) to authenticated;
