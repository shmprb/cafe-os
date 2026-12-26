begin;
set local search_path = public, extensions;
select plan(12);

create temporary table fixture as
select gen_random_uuid() as org, gen_random_uuid() as shop, gen_random_uuid() as owner_id,
       gen_random_uuid() as owner_session, gen_random_uuid() as buyer, gen_random_uuid() as buyer_session,
       gen_random_uuid() as customer, gen_random_uuid() as reward, gen_random_uuid() as version,
       gen_random_uuid() as seed_sale, gen_random_uuid() as seed_receipt,
       null::uuid as claim1, null::uuid as claim2;

insert into auth.users(id, email, email_confirmed_at)
select owner_id, 'rate-owner@example.test', now() from fixture
union all select buyer, 'rate-buyer@example.test', now() from fixture;

insert into auth.sessions(id, user_id)
select owner_session, owner_id from fixture
union all select buyer_session, buyer from fixture;

create function pg_temp.sign_as(actor uuid, session_id uuid, aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', actor, 'session_id', session_id, 'aal', aal, 'role', 'authenticated')::text, true);
end $$;

select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
insert into public.organisations(id, name, ready) select org, 'Rate Recovery Test', true from fixture;
insert into public.organisation_memberships(organisation_id, user_id, role) select org, owner_id, 'owner' from fixture;
insert into public.outlets(organisation_id, id, name) select org, shop, 'Counter' from fixture;
insert into public.customers(organisation_id, id, registration_outlet_id, display_name)
select org, customer, shop, 'Rate Buyer' from fixture;
insert into public.loyalty_accounts(organisation_id, customer_id) select org, customer from fixture;
insert into cafe_private.customer_contacts(organisation_id, customer_id, phone)
select org, customer, '+919000000099' from fixture;
insert into cafe_private.customer_portal_links(organisation_id, customer_id, user_id)
select org, customer, buyer from fixture;
insert into public.loyalty_rewards(organisation_id, id) select org, reward from fixture;
insert into public.loyalty_reward_versions(organisation_id, id, reward_id, item, size, cost, minimum)
select org, version, reward, 'Cookie', 'One', 25, 10000 from fixture;
update public.loyalty_rewards set current_version = version from fixture where id = reward;

-- One prior sale gives the customer 100 available points at the initial rate.
insert into public.loyalty_receipts(organisation_id, outlet_id, id, number)
select org, shop, seed_receipt, 'RATE-SEED' from fixture;
insert into public.loyalty_sales(organisation_id, outlet_id, id, customer_id, receipt_id, receipt,
  request_id, eligible_paise, points_per_hundred, earned_points, redeemed_points, actor_id, rule_id, recorded_at)
select org, shop, seed_sale, customer, seed_receipt, 'RATE-SEED', gen_random_uuid(), 100000, 10, 100, 0,
  owner_id, g.rule_id, now() - interval '1 day'
from fixture join public.organisations g on g.id = org;
insert into public.loyalty_ledger(organisation_id, sale_id, customer_id, event, delta, actor_id, recorded_at, available_on)
select org, seed_sale, customer, 'earned', 100, owner_id, now() - interval '1 day', cafe_private.today() from fixture;

select is((cafe_private.balance(org, customer)->>'available')::int, 100, 'customer starts with available points') from fixture;

select public.cafe_find_loyalty_customer(org, shop, '+919000000099') from fixture;
update fixture set claim1 = (public.cafe_request_reward(org, shop, customer, version, 30000, gen_random_uuid(), g.rule_id)->>'id')::uuid
from public.organisations g where g.id = org;
select is((select status from cafe_private.reward_requests where id = claim1), 'requested', 'reward request waits for approval') from fixture;

select lives_ok(format('select public.cafe_set_earn_rate(%L, 20)', org), 'owner changes the earning rate') from fixture;
select is((select status from cafe_private.reward_requests where id = claim1), 'cancelled', 'rate change cancels a waiting request') from fixture;
select is((select count(*) from public.cafe_audit_events where organisation_id = org and action = 'reward_cancelled' and subject_id = claim1 and details->>'reason' = 'rate_changed'), 1::bigint, 'cancellation is recorded in audit history') from fixture;
select is(cafe_private.balance(org, customer)->>'reserved', '0', 'cancelled request holds no points') from fixture;

select pg_temp.sign_as(buyer, buyer_session, 'aal1') from fixture;
select is(public.cafe_claim(claim1, 'approve')->>'status', 'cancelled', 'stale approval returns cancelled status') from fixture;

select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
update fixture set claim2 = (public.cafe_request_reward(org, shop, customer, version, 30000, gen_random_uuid(), g.rule_id)->>'id')::uuid
from public.organisations g where g.id = org;
select is((select status from cafe_private.reward_requests where id = claim2), 'requested', 'new request uses the updated rule') from fixture;
select pg_temp.sign_as(buyer, buyer_session, 'aal1') from fixture;
select is(public.cafe_claim(claim2, 'approve')->>'status', 'approved', 'customer approves the new request') from fixture;
select is(cafe_private.balance(org, customer)->>'reserved', '25', 'approved reward holds the expected points') from fixture;

select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
select lives_ok(format('select public.cafe_set_earn_rate(%L, 10)', org), 'owner changes the rate again') from fixture;
select is((select status from cafe_private.reward_requests where id = claim2), 'approved', 'rate change keeps an already approved reward') from fixture;

select * from finish();
rollback;
