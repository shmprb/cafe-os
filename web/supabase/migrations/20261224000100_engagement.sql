-- All customer and delivery data is private. App access is through scoped functions below.
create table cafe_private.brand (
 org uuid primary key references public.organisations,
 title text not null default 'Coffee club' check(length(trim(title)) between 1 and 60),
 colour text not null default '#126459' check(colour ~ '^#[0-9a-fA-F]{6}$'),
 logo text not null default '' check(logo='' or (length(logo)<=11000 and logo ~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$')),
 review text not null default '' check(review='' or (length(review)<=500 and review ~ '^https://(g\.page|maps\.app\.goo\.gl|maps\.google\.com|search\.google\.com|www\.google\.com)/[^[:space:]\\]+$')),
 reward text not null default '' check(length(reward)<=80),
 sms_header text not null default '' check(sms_header='' or sms_header ~ '^[A-Z0-9]{6}$'),
 wa_header text not null default '' check(length(wa_header)<=60 and wa_header !~ '[[:cntrl:]]')
);
create table cafe_private.members (
 org uuid not null, person uuid not null, invite uuid unique not null default gen_random_uuid(),
 sms boolean not null default false, whatsapp boolean not null default false,
 birthday date, anniversary date,
 primary key(org,person), foreign key(org,person) references public.loyalty_accounts
);
create table cafe_private.permissions (
 org uuid,person uuid, changed timestamptz not null default clock_timestamp(), sms boolean not null, whatsapp boolean not null,
 notice text default 'offers-v1', foreign key(org,person) references public.loyalty_accounts
);
create table cafe_private.ratings (
 org uuid, person uuid, stars int not null check(stars between 1 and 5), note text not null check(length(note)<=500),
 day date default cafe_private.today(), written timestamptz default clock_timestamp(),
 primary key(org,person,day), foreign key(org,person) references public.loyalty_accounts
);
create table cafe_private.referrals (
 org uuid, person uuid, sponsor uuid not null, reward text not null, joined timestamptz default clock_timestamp(),
 primary key(org,person), check(person<>sponsor),
 foreign key(org,person) references public.loyalty_accounts, foreign key(org,sponsor) references public.loyalty_accounts
);
create table cafe_private.campaigns (
 org uuid references public.organisations, id uuid default gen_random_uuid(), title text not null check(length(trim(title)) between 1 and 60),
 channel text not null check(channel in ('portal','sms','whatsapp')),
 audience text not null check(audience in ('all','welcome','first','repeat','inactive','birthday','anniversary')),
 recurring boolean not null, starts timestamptz not null, created timestamptz not null default now(),
 body text not null check(length(trim(body)) between 1 and 360), gift text not null check(length(gift)<=80),
 template text not null check(template='' or template ~ '^[a-zA-Z0-9_]{1,100}$'), header text not null,
 rate int not null check(rate between 0 and 100000), active boolean not null default true, completed timestamptz,
 primary key(org,id), check(not recurring or audience<>'all')
);
create table cafe_private.deliveries (
 id uuid primary key default gen_random_uuid(), org uuid not null, person uuid not null, campaign uuid, source uuid, occasion text not null,
 gift text not null, code text not null default upper(left(replace(gen_random_uuid()::text,'-',''),12)),
 status text not null check(status in ('portal','preview','queued','sending','accepted','delivered','failed','cancelled','unknown')),
 provider_id text, cost int check(cost>=0), issued timestamptz not null default clock_timestamp(), used timestamptz,
 unique(org,code), unique(org,person,campaign,occasion), unique(org,person,source),
 foreign key(org,person) references public.loyalty_accounts, foreign key(org,campaign) references cafe_private.campaigns,
 foreign key(org,source) references public.loyalty_sales(organisation_id,id),
 check((source is null)<>(campaign is null))
);
create index marketing_sales on public.loyalty_sales(organisation_id,customer_id,recorded_at);
create index marketing_queue on cafe_private.deliveries(status,issued);
create index marketing_referrals on cafe_private.referrals(org,sponsor);
alter table cafe_private.brand enable row level security;
alter table cafe_private.members enable row level security;
alter table cafe_private.permissions enable row level security;
alter table cafe_private.ratings enable row level security;
alter table cafe_private.referrals enable row level security;
alter table cafe_private.campaigns enable row level security;
alter table cafe_private.deliveries enable row level security;
revoke all on all tables in schema cafe_private from public,anon,authenticated;

create view cafe_private.audience as
select l.organisation_id org,l.customer_id person,l.linked_at,coalesce(m.sms,false) sms,coalesce(m.whatsapp,false) whatsapp,
 s.visits,s.last_visit,
 array_remove(array['all',
 case when l.linked_at>now()-interval '24 hours' then 'welcome' end,
 case when s.visits=1 then 'first' end,
 case when s.visits>=2 then 'repeat' end,
 case when s.last_visit<=now()-interval '30 days' then 'inactive' end,
 case when to_char(m.birthday,'MMDD')=to_char(cafe_private.today(),'MMDD') then 'birthday' end,
 case when to_char(m.anniversary,'MMDD')=to_char(cafe_private.today(),'MMDD') then 'anniversary' end],null) segments
from cafe_private.customer_portal_links l
join public.customers x on x.id=l.customer_id and x.active
join public.organisations g on g.id=l.organisation_id and g.active
left join cafe_private.members m on m.org=l.organisation_id and m.person=l.customer_id
cross join lateral (select count(*) visits,max(t.recorded_at) last_visit from public.loyalty_sales t
 where t.organisation_id=l.organisation_id and t.customer_id=l.customer_id
 and not exists(select from public.loyalty_reversals r where r.sale_id=t.id and r.organisation_id=t.organisation_id)) s;
revoke all on cafe_private.audience from public,anon,authenticated;

-- A referral becomes two one-use vouchers on the first paid visit. No changes to points.
create function cafe_private.reward_friend() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into cafe_private.deliveries(org,person,source,occasion,gift,status)
 select r.org,p.id,new.id,'referral',r.reward,'portal' from cafe_private.referrals r
 cross join lateral (values(r.person),(r.sponsor)) p(id)
 where r.org=new.organisation_id and r.person=new.customer_id
 and not exists(select from cafe_private.deliveries d join public.loyalty_sales t on t.id=d.source
 where d.org=r.org and t.customer_id=r.person and (d.status<>'cancelled' or d.used is not null))
 on conflict do nothing;
 return new;
end $$;
create trigger loyalty_referral after insert on public.loyalty_sales for each row execute function cafe_private.reward_friend();
create function cafe_private.void_friend() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update cafe_private.deliveries set status='cancelled' where org=new.organisation_id and source=new.sale_id and used is null;
 return new;
end $$;
create trigger reverse_referral after insert on public.loyalty_reversals for each row execute function cafe_private.void_friend();

create function cafe_private.remove_marketing() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from cafe_private.members where org=old.organisation_id and person=old.id;
 delete from cafe_private.ratings where org=old.organisation_id and person=old.id;
 delete from cafe_private.referrals where org=old.organisation_id and old.id in (person,sponsor);
 delete from cafe_private.deliveries where org=old.organisation_id and person=old.id;
 delete from cafe_private.permissions where org=old.organisation_id and person=old.id;
 return old;
end $$;
create trigger drop_marketing after update of active on public.customers for each row when (old.active and not new.active)
 execute function cafe_private.remove_marketing();

-- Run once per minute from the private worker. External jobs default to preview.
create function cafe_private.run_campaigns(c uuid,live boolean default false) returns void language plpgsql set search_path='' as $$
declare q cafe_private.campaigns;
begin
 for q in select * from cafe_private.campaigns where org=c and active and completed is null and starts<=now() for update skip locked loop
  insert into cafe_private.deliveries(org,person,campaign,occasion,gift,status)
  select c,a.person,q.id,case when not q.recurring then 'once'
   when q.audience in ('birthday','anniversary') then to_char(cafe_private.today(),'YYYY')
   when q.audience in ('inactive','repeat') then a.last_visit::text
   else 'once' end,q.gift,
   case when q.channel='portal' then 'portal' when live then 'queued' else 'preview' end
  from cafe_private.audience a where a.org=c and q.audience=any(a.segments)
   and (q.channel='portal' or (q.channel='sms' and a.sms) or (q.channel='whatsapp' and a.whatsapp))
   and (not q.recurring or q.audience not in ('first','repeat','welcome') or
     (case when q.audience='welcome' then a.linked_at else a.last_visit end)>=q.starts)
  on conflict do nothing;
  if not q.recurring then update cafe_private.campaigns set completed=now() where org=c and id=q.id;end if;
 end loop;
end $$;
revoke execute on function cafe_private.run_campaigns(uuid,boolean),cafe_private.remove_marketing(),cafe_private.reward_friend(),cafe_private.void_friend() from public,anon,authenticated;

create function public.cafe_marketing(c uuid,action text default 'read',payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=cafe_private.assert_access(c,null,true); b cafe_private.brand; target uuid; item text;
begin
 insert into cafe_private.brand(org) values(c) on conflict do nothing;
 select * into strict b from cafe_private.brand where org=c;
 case action
 when 'brand' then
  update cafe_private.brand set title=trim(payload->>'title'),colour=payload->>'colour',logo=payload->>'logo',
   review=trim(payload->>'review'),reward=trim(payload->>'reward') where org=c returning * into b;
 when 'channels' then
  update cafe_private.brand set sms_header=payload->>'sms_header',wa_header=payload->>'wa_header' where org=c returning * into b;
 when 'create' then
  if payload->>'channel'<>'portal' and (nullif(payload->>'template','') is null or
   (case when payload->>'channel'='sms' then b.sms_header else b.wa_header end)='') then
   raise exception 'Save the channel header and enter the provider template first.';end if;
  insert into cafe_private.campaigns(org,id,title,channel,audience,recurring,starts,body,gift,template,header,rate)
  values(c,(payload->>'id')::uuid,trim(payload->>'title'),payload->>'channel',payload->>'audience',(payload->>'recurring')::boolean,
   coalesce((payload->>'starts')::timestamptz,now()),trim(payload->>'body'),trim(payload->>'gift'),payload->>'template',
   case payload->>'channel' when 'sms' then b.sms_header when 'whatsapp' then b.wa_header else '' end,(payload->>'rate')::int)
  returning id into target;
 when 'pause','resume' then
  update cafe_private.campaigns set active=action='resume' where org=c and id=(payload->>'id')::uuid and completed is null returning id into target;
  if not found then raise exception 'This campaign is already complete or unavailable.';end if;
  if action='pause' then update cafe_private.deliveries set status='cancelled' where org=c and campaign=target and status='queued';end if;
 when 'redeem' then
  update cafe_private.deliveries set used=clock_timestamp()
  where org=c and code=upper(payload->>'code') and used is null and gift<>'' and status in ('portal','accepted','delivered')
  returning id,gift into target,item;
  if not found then raise exception 'Check the voucher. It may already be used or cancelled.';end if;
 when 'read' then null;
 else raise exception 'Unknown marketing action.';
 end case;
 if action<>'read' then perform cafe_private.log_event(c,'marketing_'||action,coalesce(target,c));end if;
 return jsonb_build_object('brand',to_jsonb(b),'redeemed',item,
 'segments',(select coalesce(jsonb_object_agg(label,to_jsonb(counts)-'label'),'{}') from
   (select label,count(*) total,count(*) filter(where sms) sms,count(*) filter(where whatsapp) whatsapp
    from cafe_private.audience a cross join lateral unnest(a.segments) label where org=c group by label) counts),
 'referrals',(select count(*) from cafe_private.referrals where org=c),
 'earned',(select count(distinct source) from cafe_private.deliveries where org=c and status<>'cancelled'),
 'ratings',(select coalesce(jsonb_agg(to_jsonb(f) order by written desc),'[]') from
  (select stars,note,written,x.display_name as name from cafe_private.ratings r join public.customers x on x.id=r.person where r.org=c order by written desc limit 100) f),
 'campaigns',(select coalesce(jsonb_agg(to_jsonb(q)||stats.v order by q.created desc),'[]') from cafe_private.campaigns q
  cross join lateral (select jsonb_build_object('counts',coalesce(jsonb_object_agg(s.status,s.n),'{}'),
   'used',coalesce(sum(s.used),0),'cost',sum(s.cost),'estimated',coalesce(sum(s.n) filter(where s.status in ('preview','accepted','delivered','queued')),0)*q.rate) v from
  (select d.status,count(*) n,count(d.used) used,sum(d.cost) cost from cafe_private.deliveries d where d.org=c and d.campaign=q.id group by d.status) s) stats
  where q.org=c));
end $$;

create function public.cafe_club(c uuid,action text default 'read',payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare k uuid:=cafe_private.me(c); b cafe_private.brand; m cafe_private.members; sponsor_id uuid;
begin
 perform cafe_private.lock_account(c,k);
 perform cafe_private.me(c);
 insert into cafe_private.members(org,person) values(c,k) on conflict do nothing;
 select * into m from cafe_private.members where org=c and person=k;
 select * into b from cafe_private.brand where org=c;
 case action
 when 'preferences' then
  update cafe_private.members set sms=(payload->>'sms')::boolean,whatsapp=(payload->>'whatsapp')::boolean,
   birthday=('2000-'||(payload->>'birthday'))::date,anniversary=('2000-'||(payload->>'anniversary'))::date
  where org=c and person=k returning * into m;
  insert into cafe_private.permissions(org,person,sms,whatsapp) values(c,k,m.sms,m.whatsapp);
  update cafe_private.deliveries d set status='cancelled' from cafe_private.campaigns q
   where d.org=c and d.person=k and d.status='queued' and q.org=c and q.id=d.campaign
   and ((q.channel='sms' and not m.sms) or (q.channel='whatsapp' and not m.whatsapp));
 when 'feedback' then
  insert into cafe_private.ratings(org,person,stars,note) values(c,k,(payload->>'stars')::int,trim(payload->>'note'))
  on conflict(org,person,day) do update set stars=excluded.stars,note=excluded.note,written=clock_timestamp();
 when 'refer' then
  select a.person into sponsor_id from cafe_private.members a join cafe_private.audience v on v.org=c and v.person=a.person
   where a.org=c and a.invite=(payload->>'invite')::uuid and v.visits>0;
  if coalesce(b.reward,'')='' or sponsor_id is null or sponsor_id=k or exists(select from public.loyalty_sales where organisation_id=c and customer_id=k)
   then raise exception 'Use a valid friend link before your first purchase.';end if;
  insert into cafe_private.referrals(org,person,sponsor,reward) values(c,k,sponsor_id,b.reward);
 when 'read' then null;
 else raise exception 'Unknown member action.';
 end case;
 return jsonb_build_object('brand',case when b.org is not null then to_jsonb(b)-'sms_header'-'wa_header' end,
 'sms',m.sms,'whatsapp',m.whatsapp,'birthday',to_char(m.birthday,'MM-DD'),'anniversary',to_char(m.anniversary,'MM-DD'),
 'invite',case when exists(select from cafe_private.audience where org=c and person=k and visits>0) then m.invite end,
 'joined',exists(select from cafe_private.referrals where org=c and person=k),
 'friends',(select count(*) from cafe_private.referrals where org=c and sponsor=k),
 'offers',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'title',coalesce(q.title,'Friend reward'),
 'body',q.body,'gift',d.gift,'code',case when d.gift<>'' then d.code end) order by d.issued desc),'[]')
 from cafe_private.deliveries d left join cafe_private.campaigns q on q.org=c and q.id=d.campaign
 where d.org=c and d.person=k and d.used is null and d.status in ('portal','accepted','delivered')));
end $$;
revoke execute on function public.cafe_marketing(uuid,text,jsonb),public.cafe_club(uuid,text,jsonb) from public,anon;
grant execute on function public.cafe_marketing(uuid,text,jsonb),public.cafe_club(uuid,text,jsonb) to authenticated;

