-- Require the owner's verified second factor even when calling staff operations directly.
create or replace function cafe_private.assert_access(p_cafe uuid,p_outlet uuid,p_owner boolean)
returns uuid language plpgsql stable set search_path='' as $$
declare u uuid:=cafe_private.verified_actor();
begin
 if not exists(select from public.organisation_memberships m join public.organisations g on m.organisation_id=g.id
 where m.user_id=u and m.organisation_id=p_cafe and m.active and g.active and (not p_owner or m.role='owner')
 and (p_outlet is null or exists(select from public.outlets o where o.organisation_id=p_cafe and o.id=p_outlet
 and o.active and (m.role='owner' or exists(select from public.outlet_assignments a where a.organisation_id=p_cafe and a.user_id=u and a.outlet_id=p_outlet)))))
 then raise exception 'Access to this café or outlet is unavailable.' using errcode='42501'; end if;
 if p_owner or exists(select from public.organisation_memberships m where m.user_id=u and m.organisation_id=p_cafe and m.role='owner') then perform cafe_private.mfa(); end if;
 return u;
end $$;

create or replace function cafe_private.sale_view(s public.loyalty_sales,viewer text) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'receipt',s.receipt,'name',x.display_name,'customer',x.id,'o',s.outlet_id,'outlet',o.name,'at',s.recorded_at,
 'earned',s.earned_points,'spent',s.redeemed_points,'eligible',s.eligible_paise,'rule',s.rule_id,'rate',s.points_per_hundred,
 'item',v.item||' · '||v.size,'reward_version',s.reward_version,'actor',case when viewer='owner' then coalesce(u.email::text,'Former team member') when viewer='staff' then 'You' else 'Café team' end,
 'status',case when next_sale.id is not null then 'corrected' when r.id is not null then 'reversed' else 'completed' end,
 'reason',case when viewer='owner' then r.reason end,'previous',case when viewer='owner' then s.previous_id end,
 'replacement',case when viewer='owner' then next_sale.id end,'reversed_at',r.recorded_at,
 'balance',case when viewer<>'staff' or exists(select from cafe_private.selections where actor=auth.uid() and customer_id=x.id and until_at>now() and outlet_id=s.outlet_id)
 then cafe_private.balance(s.organisation_id,x.id) else null end)
 from public.outlets o join public.customers x on x.id=s.customer_id left join auth.users u on u.id=s.actor_id
 left join public.loyalty_reward_versions v on v.id=s.reward_version left join public.loyalty_reversals r on r.sale_id=s.id
 left join public.loyalty_sales next_sale on next_sale.previous_id=s.id where o.id=s.outlet_id
$$;

create or replace function public.cafe_record_loyalty_sale(c uuid,o uuid,customer uuid,req uuid,receipt_no text,amount bigint,rule uuid,claim uuid default null,series text default null,business_day date default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare key_id uuid; payload jsonb; result_id uuid; s public.loyalty_sales; mode text; d text:=''; seq text:=''; label text:=upper(btrim(receipt_no));
begin
 perform cafe_private.lock_cafe(c,o);
 select numbering into mode from public.outlets where id=o;
 if mode='daily' then
  d:=business_day::text; seq:=upper(btrim(series));
  if business_day is null or business_day>cafe_private.today() or seq is null or seq !~ '^[A-Z0-9_-]{1,20}$'
  then raise exception 'Check the printed date and till series.';end if;
 end if;
 if coalesce(length(label),0) not between 1 and 64 or label ~ '[[:cntrl:]]' or amount is null or amount not between 1 and 100000000
 then raise exception 'Check the receipt and eligible subtotal.';end if;
 payload:=jsonb_build_array('sale',o,customer,label,amount,rule,claim,seq,d);
 result_id:=cafe_private.retry(c,req,payload);
 if result_id is not null then select * into strict s from public.loyalty_sales where id=result_id;
 else
  perform cafe_private.lock_account(c,customer);
  if claim is null then
   perform cafe_private.selected(c,o,customer);
   if not exists(select from public.organisations where id=c and rule_id=rule) then raise exception 'QUOTE_CHANGED';end if;
  end if;
  insert into public.loyalty_receipts(organisation_id,outlet_id,number,series_key,day_key) values(c,o,label,seq,d) on conflict do nothing returning id into key_id;
  if not found then raise exception 'DUPLICATE_RECEIPT';end if;
  s:=cafe_private.write_sale(c,o,customer,req,key_id,amount,rule,claim);
  insert into cafe_private.operation_requests values(c,req,auth.uid(),payload,s.id);
 end if;
 return cafe_private.sale_view(s,'receipt');
end $$;
create or replace function public.cafe_result(c uuid,req uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,false); s public.loyalty_sales;
begin
 select * into s from public.loyalty_sales where organisation_id=c and request_id=req and actor_id=u;
 if not found then return null; end if;
 perform cafe_private.assert_access(c,s.outlet_id,false);
 return cafe_private.sale_view(s,'receipt');
end $$;
