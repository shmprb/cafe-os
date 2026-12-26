-- Derive review items from the original redemption and reversal. This also covers
-- sales reversed before this upgrade without changing used vouchers or audit history.
create or replace function public.cafe_marketing(c uuid,action text default 'read',payload jsonb default '{}')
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
 'earned',(select count(distinct d.source) from cafe_private.deliveries d
   where d.org=c and d.source is not null and d.status<>'cancelled'
   and not exists(select from public.loyalty_reversals r where r.organisation_id=d.org and r.sale_id=d.source)),
 'referralReviews',(select coalesce(jsonb_agg(jsonb_build_object(
     'code',d.code,'gift',d.gift,'used',d.used,'reversed',r.recorded_at,'reason',r.reason)
     order by r.recorded_at desc,d.code),'[]'::jsonb)
   from cafe_private.deliveries d join public.loyalty_reversals r
     on r.organisation_id=d.org and r.sale_id=d.source
   where d.org=c and d.used is not null),
 'ratings',(select coalesce(jsonb_agg(to_jsonb(f) order by written desc),'[]') from
  (select stars,note,written,x.display_name as name from cafe_private.ratings r join public.customers x on x.id=r.person where r.org=c order by written desc limit 100) f),
 'campaigns',(select coalesce(jsonb_agg(to_jsonb(q)||stats.v order by q.created desc),'[]') from cafe_private.campaigns q
  cross join lateral (select jsonb_build_object('counts',coalesce(jsonb_object_agg(s.status,s.n),'{}'),
   'used',coalesce(sum(s.used),0),'cost',sum(s.cost),'estimated',coalesce(sum(s.n) filter(where s.status in ('preview','accepted','delivered','queued')),0)*q.rate) v from
  (select d.status,count(*) n,count(d.used) used,sum(d.cost) cost from cafe_private.deliveries d where d.org=c and d.campaign=q.id group by d.status) s) stats
  where q.org=c));
end $$;
