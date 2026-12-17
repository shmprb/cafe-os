-- A reversal is a new set of postings. The original receipt and events remain immutable.
create function cafe_private.undo(s public.loyalty_sales,why text,r uuid) returns uuid language plpgsql set search_path='' as $$
declare rev uuid; b jsonb;
begin
 if coalesce(length(btrim(why)),0) not between 1 and 240 then raise exception 'Provide a reason up to 240 characters.';end if;
 if exists(select from public.loyalty_reversals where sale_id=s.id) then raise exception 'This entry was already reversed.';end if;
 insert into public.loyalty_reversals(organisation_id,sale_id,actor_id,reason) values(s.organisation_id,s.id,auth.uid(),btrim(why)) returning id into rev;
 insert into public.loyalty_ledger(organisation_id,sale_id,customer_id,event,delta,actor_id,available_on)
 select l.organisation_id,l.sale_id,l.customer_id,case l.event when 'earned' then 'earn_reversed' else 'redemption_returned' end,
 -l.delta,auth.uid(),case when l.event='earned' then l.available_on else cafe_private.today() end
 from public.loyalty_ledger l where l.sale_id=s.id and l.event in ('earned','redeemed');
 b:=cafe_private.balance(s.organisation_id,s.customer_id);
 if (b->>'available')::bigint<0 or (b->>'pending')::bigint<0 then raise exception 'These points have been used or reserved. No changes were made.';end if;
 perform cafe_private.log_event(s.organisation_id,'loyalty_sale_reversed',s.id,s.outlet_id,r,jsonb_build_object('reversal_id',rev));
 return rev;
end $$;
create function public.cafe_reverse_loyalty_sale(c uuid,sale uuid,reason text,req uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare s public.loyalty_sales; payload jsonb:=jsonb_build_array('reverse',sale,btrim(reason)); rev uuid;
begin
 perform cafe_private.assert_access(c,null,true);
 perform 1 from public.organisations where id=c for update;
 rev:=cafe_private.retry(c,req,payload);
 if rev is not null then return rev;end if;
 select * into s from public.loyalty_sales where organisation_id=c and id=sale for update;
 if not found then raise exception 'Transaction unavailable.';end if;
 if exists(select from cafe_private.reward_requests where original_id=sale and status='approved') then raise exception 'Resolve the pending correction first.';end if;
 perform cafe_private.lock_account(c,s.customer_id);
 rev:=cafe_private.undo(s,reason,req);
 insert into cafe_private.operation_requests values(c,req,auth.uid(),payload,rev);
 return rev;
end $$;
create function public.cafe_correct(c uuid,sale uuid,reason text,req uuid,customer uuid,claim uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.loyalty_sales; replacement public.loyalty_sales; payload jsonb:=jsonb_build_array('correct',sale,customer,btrim(reason),claim); saved uuid;
begin
 perform cafe_private.assert_access(c,null,true);
 perform 1 from public.organisations where id=c for update;
 saved:=cafe_private.retry(c,req,payload);
 if saved is not null then select * into strict replacement from public.loyalty_sales where id=saved;return cafe_private.sale_view(replacement,'owner');end if;
 select * into s from public.loyalty_sales where organisation_id=c and id=sale for update;
 if not found or customer=s.customer_id then raise exception 'Choose a different customer for the original sale.';end if;
 if (s.redeemed_points>0)<>(claim is not null) or (claim is not null and not exists(select from cafe_private.reward_requests r where r.id=claim and r.original_id=sale and r.reward_version=s.reward_version and r.customer_id=customer and r.status='approved')) then raise exception 'APPROVAL_REQUIRED';end if;
 if exists(select from cafe_private.reward_requests where original_id=sale and status='approved' and id is distinct from claim) then raise exception 'Resolve the existing correction approval first.'; end if;
 if claim is null then perform cafe_private.selected(c,s.outlet_id,customer);end if;
 perform cafe_private.lock_account(c,least(s.customer_id,customer));
 perform cafe_private.lock_account(c,greatest(s.customer_id,customer));
 perform cafe_private.undo(s,reason,req);
 replacement:=cafe_private.write_sale(c,s.outlet_id,customer,req,s.receipt_id,s.eligible_paise,s.rule_id,claim,sale);
 insert into cafe_private.operation_requests values(c,req,auth.uid(),payload,replacement.id);
 perform cafe_private.log_event(c,'customer_corrected',replacement.id,s.outlet_id,req,jsonb_build_object('previous',sale));
 return cafe_private.sale_view(replacement,'owner');
end $$;
create unique index one_correction_hold on cafe_private.reward_requests(original_id) where original_id is not null and status='approved';

do $grant$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in ('cafe_correct','cafe_reverse_loyalty_sale') loop
 execute format('revoke execute on function %s from public,anon',f);
 execute format('grant execute on function %s to authenticated',f);
 end loop;
end $grant$;
revoke execute on all functions in schema cafe_private from public,anon,authenticated;
