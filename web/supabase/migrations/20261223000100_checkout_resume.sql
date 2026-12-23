-- A request can reach the server even if the tab closes before its response.
create function public.cafe_checkout_claim(c uuid,o uuid,req uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := cafe_private.assert_access(c,o,false);
begin
 return (select cafe_private.claim_view(q) from cafe_private.reward_requests q
   where q.organisation_id=c and q.outlet_id=o and q.creator=actor
     and q.request_id=req and q.original_id is null);
end $$;
revoke all on function public.cafe_checkout_claim(uuid,uuid,uuid) from public,anon;
grant execute on function public.cafe_checkout_claim(uuid,uuid,uuid) to authenticated;