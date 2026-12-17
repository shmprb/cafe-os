revoke select on public.customers,public.cafe_audit_events,public.loyalty_ledger from authenticated;
create index sales_by_person on public.loyalty_sales(organisation_id,customer_id,recorded_at desc);
create index sales_by_staff on public.loyalty_sales(organisation_id,actor_id,outlet_id,recorded_at desc);
create function public.cafe_history(c uuid,o uuid default null,start_day date default null,end_day date default null,search text default null,
 filter_status text default null,customer uuid default null,sale uuid default null,page_no integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,false); who text;
begin
 select role into who from public.organisation_memberships where organisation_id=c and user_id=u;
 return coalesce((select jsonb_agg(cafe_private.sale_view(t.s,who)) from (
 select s from public.loyalty_sales s left join public.loyalty_reversals r on r.sale_id=s.id left join public.loyalty_sales n on n.previous_id=s.id
 where s.organisation_id=c and (o is null or s.outlet_id=o) and (customer is null or s.customer_id=customer) and (sale is null or s.id=sale)
 and (who='owner' or (s.actor_id=u and exists(select from public.outlet_assignments a join public.outlets v on v.id=a.outlet_id
 where a.organisation_id=c and a.user_id=u and a.outlet_id=s.outlet_id and v.active)))
 and (start_day is null or s.recorded_at>=start_day::timestamp at time zone 'Asia/Kolkata')
 and (end_day is null or s.recorded_at<(end_day+1)::timestamp at time zone 'Asia/Kolkata')
 and (nullif(search,'') is null or strpos(upper(s.receipt),upper(search))>0)
 and (coalesce(filter_status,'all')='all' or filter_status=case when n.id is not null then 'corrected' when r.id is not null then 'reversed' else 'completed' end)
 order by s.recorded_at desc,s.id limit 25 offset greatest(0,page_no)*25) t),'[]');
end $$;
create function public.cafe_my_history(c uuid,page_no integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare k uuid:=cafe_private.me(c);
begin
 return coalesce((select jsonb_agg(cafe_private.sale_view(t.s,'customer')) from (select s from public.loyalty_sales s
 where organisation_id=c and customer_id=k order by s.recorded_at desc,s.id limit 25 offset greatest(0,page_no)*25)t),'[]');
end $$;
create function public.cafe_directory(c uuid,search text default null,page_no integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform cafe_private.assert_access(c,null,true);
 return coalesce((select jsonb_agg(cafe_private.person(c,t.id)) from (
 select x.id from public.customers x join cafe_private.customer_contacts p on p.customer_id=x.id where x.organisation_id=c and x.active
 and (nullif(search,'') is null or strpos(lower(x.display_name),lower(search))>0 or p.phone=search or p.phone='+91'||search)
 order by x.display_name,x.id limit 25 offset greatest(0,page_no)*25)t),'[]');
end $$;
create function public.cafe_overview(c uuid,o uuid,day date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a timestamptz:=day::timestamp at time zone 'Asia/Kolkata'; b timestamptz:=(day+1)::timestamp at time zone 'Asia/Kolkata';
begin
 perform cafe_private.assert_access(c,null,true);
 return (select jsonb_build_object('sales',count(*),'earned',coalesce(sum(s.earned_points),0),'redeemed',count(s.claim_id),
 'enrolled',(select count(*) from public.customers where organisation_id=c and (o is null or registration_outlet_id=o) and created_at>=a and created_at<b),
 'unresolved',(select count(*) from cafe_private.reward_requests where organisation_id=c and (o is null or outlet_id=o) and status='approved' and approved_at<=now()-interval '15 minutes'),
 'recent',(select coalesce(jsonb_agg(x.val),'[]') from (select val from jsonb_array_elements(public.cafe_history(c,o,day,day)) val limit 6)x))
 from public.loyalty_sales s where s.organisation_id=c and (o is null or s.outlet_id=o) and s.recorded_at>=a and s.recorded_at<b
 and not exists(select from public.loyalty_reversals where sale_id=s.id));
end $$;
create function public.cafe_audit(c uuid,page_no integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform cafe_private.assert_access(c,null,true);
 return coalesce((select jsonb_agg(t.event) from (select jsonb_build_object('id',e.id,'action',e.action,'at',e.occurred_at,
 'actor',coalesce(u.email::text,'Customer or former member'),'outlet',o.name,'subject',e.subject_id,'details',e.details) as event
 from public.cafe_audit_events e left join public.outlets o on o.id=e.outlet_id
 left join public.organisation_memberships m on m.user_id=e.actor_id and m.organisation_id=c left join auth.users u on u.id=m.user_id
 where e.organisation_id=c order by e.occurred_at desc,e.id limit 25 offset greatest(0,page_no)*25)t),'[]');
end $$;
create function public.cafe_privacy(c uuid,op text) returns uuid language plpgsql security definer set search_path='' as $$
declare k uuid:=cafe_private.me(c); r uuid;
begin
 perform cafe_private.lock_account(c,k);
 if op='withdraw' and exists(select from cafe_private.reward_requests where organisation_id=c and customer_id=k and status='approved') then raise exception 'Settle the approved reward before leaving.';end if;
 insert into cafe_private.privacy_requests(organisation_id,customer_id,kind) values(c,k,op)
 on conflict(organisation_id,customer_id,kind) where closed_at is null do nothing returning id into r;
 if r is null then raise exception 'A request is already open.';end if;
 if op='withdraw' then
  insert into cafe_private.customer_consent_events(organisation_id,customer_id,actor,action) values(c,k,auth.uid(),'withdraw');
  update public.customers set active=false where id=k;
  update cafe_private.reward_requests set status='cancelled' where customer_id=k and status='requested';
  delete from cafe_private.customer_portal_links where customer_id=k;
  delete from cafe_private.customer_portal_invites where customer_id=k;
  delete from cafe_private.customer_contacts where customer_id=k;
 end if;
 perform cafe_private.log_event(c,'privacy_'||op,r);return r;
end $$;
create function public.cafe_cases(c uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform cafe_private.assert_access(c,null,true);
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',x.display_name,'customer',x.id,'kind',r.kind,'at',r.created_at) order by r.created_at)
 from cafe_private.privacy_requests r join public.customers x on x.id=r.customer_id where r.organisation_id=c and r.closed_at is null),'[]');
end $$;
create function public.cafe_close_case(c uuid,case_id uuid,reason text,corrected_name text default null) returns void language plpgsql security definer set search_path='' as $$
declare r cafe_private.privacy_requests; u uuid:=cafe_private.assert_access(c,null,true);
begin
 select * into r from cafe_private.privacy_requests where organisation_id=c and id=case_id and closed_at is null for update;
 if not found or coalesce(length(btrim(reason)),0) not between 1 and 240 then raise exception 'Check the open case and give a resolution.';end if;
 perform 1 from public.loyalty_accounts where organisation_id=c and customer_id=r.customer_id for update;
 if r.kind in ('erasure','withdraw') then
  if exists(select from cafe_private.reward_requests where customer_id=r.customer_id and status='approved') then raise exception 'Resolve approved rewards first.';end if;
  update public.customers set active=false,display_name='Former customer' where id=r.customer_id;
  delete from cafe_private.customer_contacts where customer_id=r.customer_id;
  delete from cafe_private.customer_portal_invites where customer_id=r.customer_id;
  delete from cafe_private.customer_portal_links where customer_id=r.customer_id;
  update cafe_private.reward_requests set status='cancelled' where customer_id=r.customer_id and status='requested';
 elsif r.kind='correction' then
  if coalesce(length(btrim(corrected_name)),0) not between 1 and 100 then raise exception 'Enter the corrected name.';end if;
  update public.customers set display_name=btrim(corrected_name) where id=r.customer_id and active;
 end if;
 update cafe_private.privacy_requests set closed_by=u,closed_at=now(),resolution=btrim(reason) where id=case_id;
 perform cafe_private.log_event(c,'privacy_resolved',case_id);
end $$;
create function public.cafe_export(c uuid,customer uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform cafe_private.assert_access(c,null,true);
 if not exists(select from public.customers where organisation_id=c and id=customer) then raise exception 'Customer unavailable.';end if;
 perform cafe_private.log_event(c,'customer_export',customer);
 return jsonb_build_object('customer',cafe_private.person(c,customer),'phone',(select phone from cafe_private.customer_contacts where organisation_id=c and customer_id=customer),
 'consent',(select jsonb_agg(jsonb_build_object('at',occurred_at,'action',action,'notice',notice_version)) from cafe_private.customer_consent_events where organisation_id=c and customer_id=customer),
 'transactions',(select coalesce(jsonb_agg(cafe_private.sale_view(s,'customer') order by recorded_at),'[]') from public.loyalty_sales s where organisation_id=c and customer_id=customer));
end $$;

do $grant$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in ('cafe_history','cafe_my_history','cafe_directory','cafe_overview','cafe_audit','cafe_privacy','cafe_cases','cafe_close_case','cafe_export') loop
 execute format('revoke execute on function %s from public,anon',f);
 execute format('grant execute on function %s to authenticated',f);
 end loop;
end $grant$;
revoke execute on all functions in schema cafe_private from public,anon,authenticated;
