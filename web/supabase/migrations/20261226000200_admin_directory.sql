-- Replace in place to keep the existing signature, owner and execution grants.
create or replace function public.cafe_admin_business_list(p_search text default '',p_state text default 'all',
  p_review text default 'all',p_before_at timestamptz default null,p_before_id uuid default null,p_limit integer default 25)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  q text:=lower(btrim(coalesce(p_search,'')));
  pattern text;
  active_unsubmitted boolean;
  result jsonb;
begin
  perform cafe_admin.require_admin('business.read');
  if length(q)>100 or p_state is null or p_state not in ('all','active','inactive')
    or p_review is null or p_review not in ('all','unsubmitted','pending','reviewed','needs_changes')
    or (p_before_at is null)<>(p_before_id is null) or p_limit is null or p_limit not between 1 and 50
  then raise exception 'Invalid directory filters.' using errcode='22023'; end if;
  active_unsubmitted:=q='' and p_state='active' and p_review='unsubmitted';
  pattern:='%'||replace(replace(replace(q,'!','!!'),'%','!%'),'_','!_')||'%';

  -- Only one branch runs. Limit it before numbering and enriching the page.
  -- Without a profile there can be neither a legal name nor a review.
  with page as (
    (select g.id,g.name,g.created_at,g.active,null::text as legal_name,'unsubmitted'::text as review_status
     from public.organisations g
     where active_unsubmitted and g.active
       and not exists(select from cafe_commerce.business_profiles p where p.organisation_id=g.id)
       and (p_before_at is null or (g.created_at,g.id)<(p_before_at,p_before_id))
     order by g.created_at desc,g.id desc limit p_limit+1)
    union all
    (select g.id,g.name,g.created_at,g.active,p.legal_name,
       case when p.organisation_id is null then 'unsubmitted' else coalesce(r.status,'pending') end as review_status
     from public.organisations g
     left join cafe_commerce.business_profiles p on p.organisation_id=g.id
     left join cafe_commerce.business_reviews r on r.organisation_id=g.id
     where not active_unsubmitted and (p_state='all' or g.active=(p_state='active'))
       and (p_review='all' or p_review=case when p.organisation_id is null then 'unsubmitted' else coalesce(r.status,'pending') end)
       and (q='' or g.id in (
         select id from public.organisations where lower(name) like pattern escape '!'
         union all select organisation_id from cafe_commerce.business_profiles where lower(legal_name) like pattern escape '!'
         union all select case when q ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then q::uuid end))
       and (p_before_at is null or (g.created_at,g.id)<(p_before_at,p_before_id))
     order by g.created_at desc,g.id desc limit p_limit+1)
  ), candidates as materialized (
    select page.*,row_number() over(order by created_at desc,id desc) as n from page
  ), visible as (
    select c.id,c.name,c.created_at,c.active,c.legal_name,c.review_status,c.n,
      (select count(*) from public.outlets o where o.organisation_id=c.id and o.active) as outlets,
      (select count(*) from public.organisation_memberships m where m.organisation_id=c.id and m.active and m.role='staff') as staff_count,
      (select case when s.current_period_end<=now() then 'expired' else s.status end from cafe_commerce.subscriptions s where s.organisation_id=c.id) as simulated_plan_status
    from candidates c where c.n<=p_limit
  )
  select jsonb_build_object('as_of',now(),'items',coalesce((select jsonb_agg(to_jsonb(v)-'n' order by v.n) from visible v),'[]'::jsonb),
    'next',case when exists(select from candidates where n>p_limit) then
      (select jsonb_build_object('at',created_at,'id',id) from candidates where n=p_limit) else null end) into result;
  return result;
end $$;
