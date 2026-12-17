create table public.loyalty_accounts (
 organisation_id uuid not null,customer_id uuid not null,primary key(organisation_id,customer_id),
 foreign key(organisation_id,customer_id) references public.customers(organisation_id,id));
insert into public.loyalty_accounts select organisation_id,id from public.customers;
create table public.loyalty_rule_versions(
 id uuid primary key default gen_random_uuid(), organisation_id uuid not null references public.organisations(id),
 rate integer not null check(rate between 0 and 30), since timestamptz not null default now(), actor uuid,
 unique(organisation_id,id));
alter table public.organisations add column rule_id uuid,add foreign key(id,rule_id) references public.loyalty_rule_versions(organisation_id,id);
create function cafe_private.snapshot_rate() returns trigger language plpgsql set search_path='' as $$
declare v uuid;
begin
 insert into public.loyalty_rule_versions(organisation_id,rate,actor) values(new.id,new.points_per_hundred,auth.uid()) returning id into v;
 update public.organisations set rule_id=v where id=new.id;
 return null;
end $$;
create trigger record_rate after insert or update of points_per_hundred on public.organisations for each row execute function cafe_private.snapshot_rate();
update public.organisations set points_per_hundred=points_per_hundred;
create table public.loyalty_rewards(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null references public.organisations(id),
 active boolean not null default true,current_version uuid,unique(organisation_id,id));
create table public.loyalty_reward_versions(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null,reward_id uuid not null,actor uuid,
 item text not null check(item in ('Cookie','Cappuccino','Premium coffee','Espresso','Latte','Cold coffee','Tea','Hot chocolate','Sandwich','Muffin','Pastry','Brownie','Croissant','Lemonade')),
 size text not null check(length(btrim(size)) between 1 and 30),cost integer not null check(cost between 1 and 1000000),
 minimum bigint not null check(minimum between 1 and 100000000),created_at timestamptz not null default now(),
 unique(organisation_id,id),unique(organisation_id,reward_id,id),
 foreign key(organisation_id,reward_id) references public.loyalty_rewards(organisation_id,id));
alter table public.loyalty_rewards add foreign key(organisation_id,id,current_version) references public.loyalty_reward_versions(organisation_id,reward_id,id);
alter table public.loyalty_sales alter column pos_paid_paise drop not null,add column rule_id uuid,
 add column reward_version uuid,add foreign key(organisation_id,rule_id) references public.loyalty_rule_versions(organisation_id,id),
 add foreign key(organisation_id,reward_version) references public.loyalty_reward_versions(organisation_id,id);
do $$
declare k text;
begin
 select conname into strict k from pg_constraint where conrelid='public.loyalty_sales'::regclass and contype='c'
 and pg_get_constraintdef(oid) like '%redeemed_points%eligible_paise%';
 execute format('alter table public.loyalty_sales drop constraint %I',k);
end $$;
alter table public.loyalty_ledger add column available_on date;
update public.loyalty_ledger set available_on=(recorded_at at time zone 'Asia/Kolkata')::date;
alter table public.loyalty_ledger alter column available_on set not null;
alter table public.loyalty_accounts enable row level security;
alter table public.loyalty_rewards enable row level security;
alter table public.loyalty_reward_versions enable row level security;
alter table public.loyalty_rule_versions enable row level security;
revoke all on public.loyalty_accounts,public.loyalty_rewards,public.loyalty_reward_versions,public.loyalty_rule_versions from public,anon,authenticated;

create function cafe_private.today() returns date language sql stable set search_path='' as $$
 select (statement_timestamp() at time zone 'Asia/Kolkata')::date
$$;
create function cafe_private.earned(amount bigint,rate integer) returns integer language sql immutable strict set search_path='' as $$
 select (amount*rate/10000)::integer
$$;
create function cafe_private.catalog(c uuid,all_items boolean default false) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'version',v.id,'active',r.active,'item',v.item,'size',v.size,'minimum',v.minimum,'cost',v.cost) order by v.cost,v.id),'[]')
 from public.loyalty_rewards r join public.loyalty_reward_versions v on v.id=r.current_version where r.organisation_id=c and (r.active or all_items)
$$;
create function public.cafe_set_earn_rate(p_cafe uuid,p_rate integer) returns void language plpgsql security definer set search_path='' as $$
begin
 perform cafe_private.assert_access(p_cafe,null,true);
 perform 1 from public.organisations where id=p_cafe for update;
 if p_rate is null or p_rate not between 0 and 30 then raise exception 'Use a whole number from 0 to 30.';end if;
 update public.organisations set points_per_hundred=p_rate where id=p_cafe and points_per_hundred<>p_rate;
 if found then perform cafe_private.log_event(p_cafe,'earn_rate_changed',p_cafe,null,null,jsonb_build_object('rate',p_rate)); end if;
end $$;
create function public.cafe_reward(c uuid,op text,target uuid default null,item_name text default null,serving text default null,price integer default null,min_paise bigint default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,true); v uuid;
begin
 perform 1 from public.organisations where id=c for update;
 if op='activate' then
  if not exists(select from public.loyalty_rewards where organisation_id=c and active) then raise exception 'Create an active reward first.'; end if;
  update public.organisations set ready=true where id=c; target:=c;
 elsif op='save' then
  if target is null then insert into public.loyalty_rewards(organisation_id) values(c) returning id into target;end if;
  insert into public.loyalty_reward_versions(organisation_id,reward_id,item,size,cost,minimum,actor)
   values(c,target,item_name,btrim(serving),price,min_paise,u) returning id into v;
  update public.loyalty_rewards set current_version=v where organisation_id=c and id=target;
 elsif op in ('pause','resume') then
  update public.loyalty_rewards set active=(op='resume') where organisation_id=c and id=target;
  if not found then raise exception 'Reward unavailable.';end if;
 else raise exception 'Invalid reward change.';end if;
 perform cafe_private.log_event(c,'reward_'||op,target,null,null,jsonb_build_object('version',v));
 return target;
end $$;
revoke execute on function public.cafe_set_earn_rate(uuid,integer),public.cafe_reward(uuid,text,uuid,text,text,integer,bigint) from public,anon;
grant execute on function public.cafe_set_earn_rate(uuid,integer),public.cafe_reward(uuid,text,uuid,text,text,integer,bigint) to authenticated;
