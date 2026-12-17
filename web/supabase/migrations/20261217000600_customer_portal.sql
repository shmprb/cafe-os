create table cafe_private.customer_portal_links(
 organisation_id uuid not null,customer_id uuid not null,user_id uuid not null references auth.users(id),
 linked_at timestamptz not null default now(),primary key(organisation_id,customer_id),unique(organisation_id,user_id),
 foreign key(organisation_id,customer_id) references public.loyalty_accounts);
create table cafe_private.customer_portal_invites(
 token_hash bytea primary key,organisation_id uuid not null,customer_id uuid not null,email text not null,
 issuer uuid not null,expires_at timestamptz default now()+interval '15 minutes' not null,
 unique(organisation_id,customer_id),foreign key(organisation_id,customer_id) references public.loyalty_accounts);
create table cafe_private.customer_consent_events(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null,customer_id uuid not null,actor uuid not null,
 action text not null check(action in ('join','withdraw')),notice_version text not null default 'loyalty-v1',occurred_at timestamptz not null default now(),
 foreign key(organisation_id,customer_id) references public.loyalty_accounts);
create table cafe_private.privacy_requests(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null,customer_id uuid not null,
 kind text not null check(kind in ('access','correction','erasure','withdraw')),created_at timestamptz default now() not null,
 closed_at timestamptz,closed_by uuid,resolution text,foreign key(organisation_id,customer_id) references public.loyalty_accounts);
create unique index one_open_case on cafe_private.privacy_requests(organisation_id,customer_id,kind) where closed_at is null;
create table cafe_private.selections(
 organisation_id uuid not null,outlet_id uuid not null,customer_id uuid not null,actor uuid not null,until_at timestamptz not null,
 primary key(organisation_id,outlet_id,actor,customer_id),foreign key(organisation_id,customer_id) references public.loyalty_accounts,
 foreign key(organisation_id,outlet_id) references public.outlets(organisation_id,id));
create table cafe_private.reward_requests(
 id uuid primary key default gen_random_uuid(),organisation_id uuid not null,outlet_id uuid not null,customer_id uuid not null,
 creator uuid not null,approver uuid,request_id uuid not null,rule_id uuid not null,reward_version uuid not null,
 amount bigint not null check(amount between 1 and 100000000),original_id uuid,
 status text not null default 'requested' check(status in ('requested','approved','cancelled','declined','expired','completed','released')),
 created_at timestamptz default now() not null,approved_at timestamptz,expires_at timestamptz default now()+interval '3 minutes' not null,
 unique(organisation_id,request_id),unique(organisation_id,id),
 foreign key(organisation_id,customer_id) references public.loyalty_accounts,
 foreign key(organisation_id,outlet_id) references public.outlets(organisation_id,id),
 foreign key(organisation_id,reward_version) references public.loyalty_reward_versions(organisation_id,id),
 foreign key(organisation_id,rule_id) references public.loyalty_rule_versions(organisation_id,id),
 foreign key(organisation_id,original_id) references public.loyalty_sales(organisation_id,id));
create unique index one_live_claim on cafe_private.reward_requests(organisation_id,customer_id) where status in ('requested','approved');
create index claims_by_org on cafe_private.reward_requests(organisation_id,status,created_at);
alter table cafe_private.customer_portal_links enable row level security;
alter table cafe_private.customer_portal_invites enable row level security;
alter table cafe_private.customer_consent_events enable row level security;
alter table cafe_private.privacy_requests enable row level security;
alter table cafe_private.selections enable row level security;
alter table cafe_private.reward_requests enable row level security;
revoke all on all tables in schema cafe_private from public,anon,authenticated;

create function cafe_private.me(c uuid) returns uuid language plpgsql stable set search_path='' as $$
declare u uuid:=cafe_private.verified_actor(); k uuid;
begin
 select l.customer_id into k from cafe_private.customer_portal_links l join public.customers x on x.id=l.customer_id
 join public.organisations g on g.id=l.organisation_id where l.user_id=u and l.organisation_id=c and x.active and g.active;
 if k is null then raise exception 'Link a verified customer account first.' using errcode='42501'; end if;
 return k;
end $$;
create function cafe_private.balance(c uuid,k uuid) returns jsonb language sql stable set search_path='' as $$
 with sums as (select coalesce(sum(delta) filter(where available_on<=cafe_private.today()),0) mature,
 coalesce(sum(delta) filter(where available_on>cafe_private.today()),0) waiting from public.loyalty_ledger where organisation_id=c and customer_id=k),
 held as (select coalesce(sum(v.cost),0) pts from cafe_private.reward_requests r join public.loyalty_reward_versions v on r.reward_version=v.id
 where r.organisation_id=c and r.customer_id=k and r.status='approved')
 select jsonb_build_object('available',mature-pts,'pending',waiting,'reserved',pts) from sums,held
$$;
create function cafe_private.person(c uuid,k uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',x.id,'name',x.display_name,'last4',right(t.phone,4),'linked',l.user_id is not null)||cafe_private.balance(c,k)
 from public.customers x join cafe_private.customer_contacts t on t.organisation_id=c and t.customer_id=x.id
 left join cafe_private.customer_portal_links l on l.organisation_id=c and l.customer_id=x.id
 where x.organisation_id=c and x.id=k and x.active
$$;
create function cafe_private.select_customer(c uuid,o uuid,k uuid) returns jsonb language plpgsql set search_path='' as $$
begin
 delete from cafe_private.selections where actor=auth.uid() and until_at<now();
 insert into cafe_private.selections values(c,o,k,auth.uid(),now()+interval '20 minutes')
 on conflict(organisation_id,outlet_id,actor,customer_id) do update set until_at=excluded.until_at;
 return cafe_private.person(c,k);
end $$;
create function cafe_private.new_link(c uuid,k uuid,address text) returns text language plpgsql set search_path='' as $$
declare token text:=replace(gen_random_uuid()::text,'-','');
begin
 address:=lower(btrim(address));
 if address is null or address !~ '^[^ @]+@[^ @]+\.[^ @]+$' or length(address)>254 then raise exception 'Check the email address.';end if;
 if not exists(select from public.customers where organisation_id=c and id=k and active) then raise exception 'Customer unavailable.';end if;
 insert into cafe_private.customer_portal_invites(token_hash,organisation_id,customer_id,email,issuer)
 values(sha256(convert_to(token,'UTF8')),c,k,address,auth.uid()) on conflict(organisation_id,customer_id) do update
 set token_hash=excluded.token_hash,email=excluded.email,issuer=excluded.issuer,expires_at=excluded.expires_at;
 perform cafe_private.log_event(c,'portal_invited',k);
 return token;
end $$;
create function public.cafe_find_loyalty_customer(p_cafe uuid,p_outlet uuid,p_phone text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(p_cafe,p_outlet,false); k uuid;
begin
 if p_outlet is null then raise exception 'Select an outlet.';end if;
 perform cafe_private.check_contact_lookup(u,p_phone);
 select customer_id into k from cafe_private.customer_contacts where organisation_id=p_cafe and phone=p_phone;
 if k is null then return null;end if;
 return cafe_private.select_customer(p_cafe,p_outlet,k);
end $$;
create function public.cafe_register_loyalty_customer(p_cafe uuid,p_outlet uuid,p_phone text,p_name text,agree boolean,email_address text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.assert_access(p_cafe,p_outlet,false); k uuid; result jsonb;
begin
 if agree is not true or p_outlet is null or coalesce(length(btrim(p_name)),0) not between 1 and 100 then raise exception 'Confirm enrolment, outlet and customer name.';end if;
 perform cafe_private.check_contact_lookup(u,p_phone);
 perform pg_advisory_xact_lock(hashtextextended(p_cafe::text||p_phone,2));
 perform cafe_private.assert_access(p_cafe,p_outlet,false);
 select customer_id into k from cafe_private.customer_contacts where organisation_id=p_cafe and phone=p_phone;
 if k is not null then return cafe_private.select_customer(p_cafe,p_outlet,k); end if;
 insert into public.customers(organisation_id,registration_outlet_id,display_name) values(p_cafe,p_outlet,btrim(p_name)) returning id into k;
 insert into cafe_private.customer_contacts values(p_cafe,k,p_phone);
 insert into public.loyalty_accounts values(p_cafe,k);
 insert into cafe_private.customer_consent_events(organisation_id,customer_id,actor,action) values(p_cafe,k,u,'join');
 perform cafe_private.log_event(p_cafe,'customer_registered',k,p_outlet);
 result:=cafe_private.select_customer(p_cafe,p_outlet,k);
 if nullif(btrim(email_address),'') is not null then result:=result||jsonb_build_object('code',cafe_private.new_link(p_cafe,k,email_address));end if;
 return result;
end $$;
create function public.cafe_issue_link(c uuid,customer uuid,email_address text,evidence text) returns text language plpgsql security definer set search_path='' as $$
begin
 perform cafe_private.assert_access(c,null,true);
 if coalesce(length(btrim(evidence)),0) not between 3 and 240 then raise exception 'Record the evidence checked in person.';end if;
 perform 1 from public.loyalty_accounts where organisation_id=c and customer_id=customer for update;
 if not found or exists(select from cafe_private.reward_requests where organisation_id=c and customer_id=customer and status='approved') then raise exception 'Check the customer and settle pending rewards first.';end if;
 delete from cafe_private.customer_portal_links where organisation_id=c and customer_id=customer;
 update cafe_private.reward_requests set status='cancelled' where organisation_id=c and customer_id=customer and status='requested';
 perform cafe_private.log_event(c,'portal_recovery_reviewed',customer,null,null,jsonb_build_object('reason',evidence));
 return cafe_private.new_link(c,customer,email_address);
end $$;
create function public.cafe_link_customer(code text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=cafe_private.verified_actor(); i cafe_private.customer_portal_invites;
begin
 select * into i from cafe_private.customer_portal_invites where token_hash=sha256(convert_to(btrim(code),'UTF8')) for update;
 if not found or now()>=i.expires_at or i.email is distinct from (select lower(email) from auth.users where id=u)
 or not exists(select from public.customers where id=i.customer_id and active)
 then raise exception 'This invitation is unavailable for your email.';end if;
 insert into cafe_private.customer_portal_links(organisation_id,customer_id,user_id) values(i.organisation_id,i.customer_id,u);
 delete from cafe_private.customer_portal_invites where token_hash=i.token_hash;
 perform cafe_private.log_event(i.organisation_id,'portal_linked',i.customer_id);
 return i.organisation_id;
end $$;
create function public.cafe_workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=cafe_private.verified_actor(); c uuid; role_name text;
begin
 select m.organisation_id,m.role into c,role_name from public.organisation_memberships m join public.organisations g on g.id=m.organisation_id
 where m.active and m.user_id=u and g.active order by g.created_at limit 1;
 return jsonb_build_object('user',u,'email',(select email from auth.users where id=u),'aal',auth.jwt()->>'aal',
 'cafe',(select jsonb_build_object('id',id,'name',name,'role',role_name,'rate',points_per_hundred,'rule',rule_id,'ready',ready) from public.organisations where id=c),
 'outlets',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'active',o.active,'numbering',o.numbering) order by o.name) from public.outlets o
 where o.organisation_id=c and (role_name='owner' or (o.active and exists(select from public.outlet_assignments where organisation_id=c and outlet_id=o.id and user_id=u)))),'[]'),
 'rewards',cafe_private.catalog(c,role_name='owner'),
 'links',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name) order by g.name) from cafe_private.customer_portal_links l join public.organisations g on g.id=l.organisation_id
 join public.customers x on x.id=l.customer_id where l.user_id=u and x.active and g.active),'[]'));
end $$;

do $grant$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in ('cafe_workspace','cafe_link_customer','cafe_issue_link','cafe_register_loyalty_customer','cafe_find_loyalty_customer') loop
 execute format('revoke execute on function %s from public,anon',f);
 execute format('grant execute on function %s to authenticated',f);
 end loop;
end $grant$;
revoke execute on all functions in schema cafe_private from public,anon,authenticated;
