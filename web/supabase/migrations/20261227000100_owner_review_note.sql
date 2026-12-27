-- Owners read the founder's note only while their details need changes.
-- Notes on any other result, and who wrote them, stay with the founder.
create or replace function public.cafe_owner_subscription(c uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.verified_actor(); orgs jsonb;
begin
 perform cafe_private.mfa();
 select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name) order by g.name,g.id) into orgs
 from public.organisations g join public.organisation_memberships m on m.organisation_id=g.id
 where m.user_id=u and m.role='owner' and m.active and g.active;
 c:=coalesce(c,(orgs->0->>'id')::uuid);
 perform cafe_private.assert_access(c,null,true);
 return cafe_commerce.details(c)||jsonb_build_object('organisations',orgs,'organisation',(select jsonb_build_object('id',id,'name',name) from public.organisations where id=c),
 'review',(select jsonb_build_object('status',r.status,'notes',case when r.status='needs_changes' then nullif(r.notes,'') end) from cafe_commerce.business_reviews r where r.organisation_id=c),
 'plans',(select jsonb_agg(to_jsonb(p) order by monthly_paise) from cafe_commerce.plans p));
end $$;
