-- Keep pending reward requests recoverable when café rules change.
-- An approved reward keeps its original rule; only requests still waiting for
-- customer approval become invalid when the earning rate changes.

create or replace function public.cafe_set_earn_rate(p_cafe uuid,p_rate integer) returns void language plpgsql security definer set search_path='' as $$
declare r record;
begin
 perform cafe_private.assert_access(p_cafe,null,true);
 perform 1 from public.organisations where id=p_cafe for update;
 if p_rate is null or p_rate not between 0 and 30 then raise exception 'Use a whole number from 0 to 30.';end if;
 update public.organisations set points_per_hundred=p_rate where id=p_cafe and points_per_hundred<>p_rate;
 if found then
  perform cafe_private.log_event(p_cafe,'earn_rate_changed',p_cafe,null,null,jsonb_build_object('rate',p_rate));
  for r in select q.id,q.outlet_id,q.request_id from cafe_private.reward_requests q
   where q.organisation_id=p_cafe and q.status='requested'
     and q.rule_id is distinct from (select rule_id from public.organisations where id=p_cafe)
   for update
  loop
   update cafe_private.reward_requests set status='cancelled' where id=r.id;
   perform cafe_private.log_event(p_cafe,'reward_cancelled',r.id,r.outlet_id,r.request_id,jsonb_build_object('reason','rate_changed'));
  end loop;
 end if;
end $$;

create or replace function public.cafe_claim(claim uuid,op text,reason text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.verified_actor(); q cafe_private.reward_requests; c uuid; k uuid; new_state text;
begin
 select organisation_id,customer_id into c,k from cafe_private.reward_requests where id=claim;
 if not found then raise exception 'Approval unavailable.';end if;
 if op in ('approve','decline') then
  if cafe_private.me(c)<>k then raise exception 'Approval unavailable.' using errcode='42501';end if;
 else
  perform cafe_private.assert_access(c,null,false);
 end if;
 perform 1 from public.organisations where id=c for share;
 perform cafe_private.lock_account(c,k);
 select * into q from cafe_private.reward_requests where id=claim for update;
 if op in ('approve','decline') then
  if cafe_private.me(c)<>k then raise exception 'Approval unavailable.' using errcode='42501';end if;
  new_state:=case when op='approve' then 'approved' else 'declined' end;
  if q.status=new_state then return cafe_private.claim_view(q);end if;
  if op='approve' and q.status in ('cancelled','expired','declined','released','completed') then
   return cafe_private.claim_view(q);
  end if;
  if op='approve' then
   if not exists(select from public.outlets where id=q.outlet_id and active)
    or not exists(select from public.organisation_memberships m where m.organisation_id=c and m.user_id=q.creator and m.active
    and (m.role='owner' or exists(select from public.outlet_assignments where organisation_id=c and outlet_id=q.outlet_id and user_id=q.creator)))
    or (q.original_id is null and (not exists(select from public.loyalty_rewards where current_version=q.reward_version and active)
     or not exists(select from public.organisations where id=c and rule_id=q.rule_id)))
    or exists(select from public.loyalty_reversals where sale_id=q.original_id)
   then
    -- The offer, rate, outlet or staff access changed after the request was
    -- sent. Close the stale request so both customer and cashier get a clear
    -- next step instead of an endlessly failing approval.
    new_state:='cancelled';
   end if;
   if new_state='approved' and (cafe_private.balance(c,k)->>'available')::bigint<(select cost from public.loyalty_reward_versions where id=q.reward_version) then raise exception 'INSUFFICIENT_POINTS';end if;
  end if;
 elsif op in ('status','cancel') then
  perform cafe_private.assert_access(c,q.outlet_id,q.creator<>u);
  if op='status' then return cafe_private.claim_view(q);end if;
  new_state:='cancelled';
 elsif op='release' then
  perform cafe_private.assert_access(c,null,true);
  if coalesce(length(btrim(reason)),0) not between 1 and 240 or q.status<>'approved' then raise exception 'Review the POS and record a reason.';end if;
  new_state:='released';
 else raise exception 'Unknown approval action.';end if;
 if op<>'release' and (q.status<>'requested' or q.expires_at<=clock_timestamp()) then raise exception 'Approval expired or already processed.';end if;
 update cafe_private.reward_requests set status=new_state,approver=case when new_state='approved' then u else approver end,
 approved_at=case when new_state='approved' then clock_timestamp() else approved_at end where id=q.id returning * into q;
 perform cafe_private.log_event(c,'reward_'||new_state,q.id,q.outlet_id,q.request_id,
  case when op='release' then jsonb_build_object('reason',reason)
       when new_state='cancelled' and op='approve' then jsonb_build_object('reason','approval no longer valid')
       else '{}' end);
 return cafe_private.claim_view(q);
end $$;

revoke all on function public.cafe_set_earn_rate(uuid,integer),public.cafe_claim(uuid,text,text) from public,anon;
grant execute on function public.cafe_set_earn_rate(uuid,integer),public.cafe_claim(uuid,text,text) to authenticated;
