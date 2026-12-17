create table public.loyalty_receipts(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null,outlet_id uuid not null,
 number text not null check(length(number) between 1 and 64),series_key text not null default '',day_key text not null default '',
 unique(organisation_id,outlet_id,id),unique(organisation_id,outlet_id,number,series_key,day_key),
 foreign key(organisation_id,outlet_id) references public.outlets(organisation_id,id));
alter table public.loyalty_receipts enable row level security;
revoke all on public.loyalty_receipts from public,anon,authenticated;
alter table public.loyalty_sales drop constraint loyalty_sales_organisation_id_outlet_id_receipt_key,
 add column receipt_id uuid, add column previous_id uuid, add column claim_id uuid,
 add foreign key(organisation_id,outlet_id,receipt_id) references public.loyalty_receipts(organisation_id,outlet_id,id),
 add foreign key(organisation_id,claim_id) references cafe_private.reward_requests(organisation_id,id),
 add foreign key(organisation_id,previous_id) references public.loyalty_sales(organisation_id,id),
 add unique(previous_id),add unique(claim_id);
insert into public.loyalty_receipts(organisation_id,outlet_id,number) select organisation_id,outlet_id,receipt from public.loyalty_sales;
update public.loyalty_sales s set receipt_id=r.id from public.loyalty_receipts r where r.organisation_id=s.organisation_id and r.outlet_id=s.outlet_id and r.number=s.receipt;
alter table public.loyalty_sales alter column receipt_id set not null;
create unique index one_root_sale on public.loyalty_sales(receipt_id) where previous_id is null;
create table cafe_private.operation_requests(
 organisation_id uuid not null references public.organisations(id),req uuid not null,actor uuid not null,details jsonb not null,
 result uuid not null,primary key(organisation_id,req));
alter table cafe_private.operation_requests enable row level security;
revoke all on cafe_private.operation_requests from public,anon,authenticated;
create function cafe_private.retry(c uuid,r uuid,payload jsonb) returns uuid language plpgsql set search_path='' as $$
declare a cafe_private.operation_requests;
begin
 if r is null then raise exception 'A submission ID is required.';end if;
 perform pg_advisory_xact_lock(hashtextextended(c::text||r::text,3));
 select * into a from cafe_private.operation_requests where organisation_id=c and req=r;
 if found and (a.actor<>auth.uid() or a.details is distinct from payload) then raise exception 'REQUEST_CONFLICT';end if;
 return a.result;
end $$;
create function cafe_private.lock_cafe(c uuid,o uuid) returns void language plpgsql set search_path='' as $$
begin
 if o is null then raise exception 'Select an active outlet.';end if;
 perform cafe_private.assert_access(c,o,false);
 perform 1 from public.organisations where id=c and ready for share;
 if not found then raise exception 'Activate the loyalty programme first.'; end if;
 perform cafe_private.assert_access(c,o,false);
end $$;
create function cafe_private.lock_account(c uuid,k uuid) returns void language plpgsql set search_path='' as $$
begin
 perform 1 from public.loyalty_accounts where organisation_id=c and customer_id=k for update;
 if not found or not exists(select from public.customers where organisation_id=c and id=k and active) then raise exception 'Customer unavailable.';end if;
end $$;
create function cafe_private.selected(c uuid,o uuid,k uuid) returns void language plpgsql set search_path='' as $$
begin
 if not exists(select from cafe_private.selections where organisation_id=c and customer_id=k and outlet_id=o and actor=auth.uid() and until_at>clock_timestamp())
 then raise exception 'Find the customer again before saving.';end if;
end $$;
create function cafe_private.claim_view(q cafe_private.reward_requests) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',q.id,'c',q.organisation_id,'o',q.outlet_id,'outlet',o.name,'name',x.display_name,'customer',x.id,
 'item',v.item||' · '||v.size,'cost',v.cost,'amount',q.amount,'rule',q.rule_id,'original',q.original_id,'at',q.created_at,'expires',q.expires_at,
 'status',case when q.status='requested' and q.expires_at<=now() then 'expired' else q.status end)
 from public.outlets o, public.customers x, public.loyalty_reward_versions v where o.id=q.outlet_id and x.id=q.customer_id and v.id=q.reward_version
$$;
create function public.cafe_request_reward(c uuid,o uuid,customer uuid,version uuid,amount bigint,req uuid,rule uuid,original uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q cafe_private.reward_requests; v public.loyalty_reward_versions;
begin
 perform cafe_private.lock_cafe(c,o);
 perform cafe_private.lock_account(c,customer);
 perform cafe_private.selected(c,o,customer);
 select * into q from cafe_private.reward_requests where organisation_id=c and request_id=req;
 if found then
  if (q.creator,q.customer_id,q.outlet_id,q.amount,q.reward_version,q.rule_id,q.original_id) is distinct from (auth.uid(),customer,o,amount,version,rule,original) then raise exception 'REQUEST_CONFLICT';end if;
  return cafe_private.claim_view(q);
 end if;
 if original is null then
  if not exists(select from public.loyalty_rewards where organisation_id=c and current_version=version and active)
   or not exists(select from public.organisations where id=c and rule_id=rule) then raise exception 'QUOTE_CHANGED';end if;
 else
  perform cafe_private.assert_access(c,o,true);
  if not exists(select from public.loyalty_sales s where s.organisation_id=c and s.id=original and s.outlet_id=o and s.reward_version=version
   and s.customer_id<>customer and s.eligible_paise=amount and s.rule_id=rule and not exists(select from public.loyalty_reversals where sale_id=s.id))
   then raise exception 'Check the original transaction.';end if;
 end if;
 select * into v from public.loyalty_reward_versions where organisation_id=c and id=version;
 if not found or amount is null or amount<v.minimum then raise exception 'MINIMUM_SPEND_NOT_MET';end if;
 if not exists(select from cafe_private.customer_portal_links where organisation_id=c and customer_id=customer) then raise exception 'Link the customer portal before spending points.'; end if;
 if (cafe_private.balance(c,customer)->>'available')::bigint<v.cost then raise exception 'INSUFFICIENT_POINTS';end if;
 update cafe_private.reward_requests set status='expired' where organisation_id=c and customer_id=customer and status='requested' and expires_at<=clock_timestamp();
 if exists(select from cafe_private.reward_requests where organisation_id=c and customer_id=customer and status in ('requested','approved')) then raise exception 'A reward is already awaiting settlement.'; end if;
 insert into cafe_private.reward_requests(organisation_id,outlet_id,customer_id,creator,request_id,reward_version,amount,rule_id,original_id)
 values(c,o,customer,auth.uid(),req,version,amount,rule,original) returning * into q;
 perform cafe_private.log_event(c,'reward_requested',q.id,o,req);
 return cafe_private.claim_view(q);
end $$;

create function public.cafe_claim(claim uuid,op text,reason text default null) returns jsonb language plpgsql security definer set search_path='' as $$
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
  if op='approve' then
   if not exists(select from public.outlets where id=q.outlet_id and active)
    or not exists(select from public.organisation_memberships m where m.organisation_id=c and m.user_id=q.creator and m.active
    and (m.role='owner' or exists(select from public.outlet_assignments where organisation_id=c and outlet_id=q.outlet_id and user_id=q.creator)))
    or (q.original_id is null and (not exists(select from public.loyalty_rewards where current_version=q.reward_version and active)
     or not exists(select from public.organisations where id=c and rule_id=q.rule_id)))
    or exists(select from public.loyalty_reversals where sale_id=q.original_id)
   then raise exception 'QUOTE_CHANGED';end if;
   if (cafe_private.balance(c,k)->>'available')::bigint<(select cost from public.loyalty_reward_versions where id=q.reward_version) then raise exception 'INSUFFICIENT_POINTS';end if;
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
 perform cafe_private.log_event(c,'reward_'||new_state,q.id,q.outlet_id,q.request_id,case when op='release' then jsonb_build_object('reason',reason) else '{}' end);
 return cafe_private.claim_view(q);
end $$;
create function public.cafe_portal(c uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare k uuid:=cafe_private.me(c);
begin
 return jsonb_build_object('customer',cafe_private.person(c,k),'rate',(select points_per_hundred from public.organisations where id=c),
 'rewards',cafe_private.catalog(c),'claims',coalesce((select jsonb_agg(cafe_private.claim_view(q)) from cafe_private.reward_requests q where q.organisation_id=c and q.customer_id=k
 and ((q.status='requested' and q.expires_at>now()) or q.status='approved')),'[]'));
end $$;
create function public.cafe_recovery(c uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform cafe_private.assert_access(c,null,true);
 return coalesce((select jsonb_agg(cafe_private.claim_view(q) order by q.created_at) from cafe_private.reward_requests q where organisation_id=c and status='approved'),'[]');
end $$;

create function cafe_private.sale_view(s public.loyalty_sales,viewer text) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'receipt',s.receipt,'name',x.display_name,'customer',x.id,'o',s.outlet_id,'outlet',o.name,'at',s.recorded_at,
 'earned',s.earned_points,'spent',s.redeemed_points,'eligible',s.eligible_paise,'rule',s.rule_id,'rate',s.points_per_hundred,
 'item',v.item||' · '||v.size,'reward_version',s.reward_version,'actor',case when viewer='owner' then coalesce(u.email::text,'Former team member') when viewer='staff' then 'You' else 'Café team' end,
 'status',case when next_sale.id is not null then 'corrected' when r.id is not null then 'reversed' else 'completed' end,
 'reason',case when viewer='owner' then r.reason end,'previous',case when viewer='owner' then s.previous_id end,
 'replacement',case when viewer='owner' then next_sale.id end,'reversed_at',r.recorded_at,
 'balance',case when viewer<>'staff' or exists(select from cafe_private.selections where actor=auth.uid() and customer_id=x.id and until_at>now() and outlet_id=s.outlet_id)
 then cafe_private.balance(s.organisation_id,x.id) else jsonb_build_object('available',0,'pending',0,'reserved',0) end)
 from public.outlets o join public.customers x on x.id=s.customer_id left join auth.users u on u.id=s.actor_id
 left join public.loyalty_reward_versions v on v.id=s.reward_version left join public.loyalty_reversals r on r.sale_id=s.id
 left join public.loyalty_sales next_sale on next_sale.previous_id=s.id where o.id=s.outlet_id
$$;

create function cafe_private.write_sale(c uuid,o uuid,k uuid,r uuid,receipt_key uuid,amount bigint,rule uuid,claim uuid,prior uuid default null)
returns public.loyalty_sales language plpgsql set search_path='' as $$
declare q cafe_private.reward_requests; v public.loyalty_reward_versions; s public.loyalty_sales;
 rate_val integer; pts integer; cost_val integer:=0; unlock date:=cafe_private.today()+1; label text;
begin
 select rate into strict rate_val from public.loyalty_rule_versions where id=rule and organisation_id=c;
 if prior is not null then
  with recursive lineage as (
   select id,previous_id,recorded_at from public.loyalty_sales where id=prior and organisation_id=c
   union all select p.id,p.previous_id,p.recorded_at from public.loyalty_sales p join lineage l on l.previous_id=p.id
  ) select (recorded_at at time zone 'Asia/Kolkata')::date+1 into strict unlock from lineage where previous_id is null;
 end if;
 if claim is not null then
  select * into q from cafe_private.reward_requests where id=claim and organisation_id=c for update;
  if not found or q.status<>'approved' or (q.customer_id,q.outlet_id,q.amount,q.rule_id,q.original_id) is distinct from (k,o,amount,rule,prior)
  then raise exception 'APPROVAL_REQUIRED'; end if;
  if q.creator<>auth.uid() then perform cafe_private.assert_access(c,o,true); end if;
  select * into strict v from public.loyalty_reward_versions where id=q.reward_version;
  if amount<v.minimum then raise exception 'MINIMUM_SPEND_NOT_MET';end if;
  cost_val:=v.cost;
  update cafe_private.reward_requests set status='completed' where id=claim;
  if (cafe_private.balance(c,k)->>'available')::bigint<cost_val then raise exception 'INSUFFICIENT_POINTS';end if;
 end if;
 pts:=cafe_private.earned(amount,rate_val);
 select concat_ws('/',nullif(day_key,''),nullif(series_key,''),number) into strict label from public.loyalty_receipts where id=receipt_key;
 insert into public.loyalty_sales(organisation_id,outlet_id,customer_id,request_id,receipt_id,receipt,eligible_paise,rule_id,points_per_hundred,
  earned_points,redeemed_points,reward_version,claim_id,previous_id,actor_id)
 values(c,o,k,r,receipt_key,label,amount,rule,rate_val,pts,cost_val,q.reward_version,claim,prior,auth.uid()) returning * into s;
 insert into public.loyalty_ledger(organisation_id,sale_id,customer_id,event,delta,actor_id,available_on)
 select c,s.id,k,t.ev,t.qty,auth.uid(),t.matures from (values('earned',pts,unlock),('redeemed',-cost_val,cafe_private.today())) t(ev,qty,matures) where t.qty<>0;
 perform cafe_private.log_event(c,'loyalty_sale_recorded',s.id,o,r,jsonb_strip_nulls(jsonb_build_object('previous',prior,'claim',claim)));
 return s;
end $$;
alter table public.loyalty_sales drop constraint loyalty_sales_receipt_check,add check(length(receipt) between 1 and 100);

create function public.cafe_record_loyalty_sale(c uuid,o uuid,customer uuid,req uuid,receipt_no text,amount bigint,rule uuid,claim uuid default null,series text default null,business_day date default null)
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
 return cafe_private.sale_view(s,'staff');
end $$;
create function public.cafe_result(c uuid,req uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(c,null,false); s public.loyalty_sales;
begin
 select * into s from public.loyalty_sales where organisation_id=c and request_id=req and actor_id=u;
 if not found then return null; end if;
 perform cafe_private.assert_access(c,s.outlet_id,false);
 return cafe_private.sale_view(s,'staff');
end $$;
create function cafe_private.guard_outlet() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.active and exists(select from cafe_private.reward_requests where outlet_id=new.id and status='approved') then raise exception 'Settle approved rewards before disabling the outlet.'; end if;
 return new;
end $$;
create trigger before_outlet_disable before update of active on public.outlets for each row execute function cafe_private.guard_outlet();

do $grant$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in ('cafe_request_reward','cafe_claim','cafe_portal','cafe_recovery','cafe_record_loyalty_sale','cafe_result') loop
 execute format('revoke execute on function %s from public,anon',f);
 execute format('grant execute on function %s to authenticated',f);
 end loop;
end $grant$;
revoke execute on all functions in schema cafe_private from public,anon,authenticated;
