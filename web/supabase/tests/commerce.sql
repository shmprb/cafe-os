begin;
set local search_path = public, extensions;
select plan(85);

create temporary table fixture as
select gen_random_uuid() as owner_id, gen_random_uuid() as owner_session,
  gen_random_uuid() as other_owner_id, gen_random_uuid() as other_owner_session,
  gen_random_uuid() as staff_id, gen_random_uuid() as staff_session,
  gen_random_uuid() as founder_id, gen_random_uuid() as founder_session,
  gen_random_uuid() as stranger_id, gen_random_uuid() as stranger_session,
  gen_random_uuid() as org, gen_random_uuid() as other_org,
  gen_random_uuid() as outlet, gen_random_uuid() as other_outlet,
  gen_random_uuid() as customer, gen_random_uuid() as enquiry,
  gen_random_uuid() as req1, gen_random_uuid() as req2,
  repeat('b', 64) as enquiry_key, repeat('c', 64) as throttle_key,
  null::jsonb as purchase1, null::jsonb as purchase2, null::jsonb as crm;

insert into auth.users (id, email, email_confirmed_at)
select owner_id, 'commerce-owner@example.test', now() from fixture
union all select other_owner_id, 'commerce-other-owner@example.test', now() from fixture
union all select staff_id, 'commerce-staff@example.test', now() from fixture
union all select founder_id, 'commerce-founder@example.test', now() from fixture
union all select stranger_id, 'commerce-stranger@example.test', now() from fixture;

insert into auth.sessions (id, user_id)
select owner_session, owner_id from fixture
union all select other_owner_session, other_owner_id from fixture
union all select staff_session, staff_id from fixture
union all select founder_session, founder_id from fixture
union all select stranger_session, stranger_id from fixture;

create function pg_temp.sign_as(actor uuid, session_id uuid, aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', actor, 'session_id', session_id, 'aal', aal, 'role', 'authenticated')::text, true);
end $$;

create function pg_temp.anonymous() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
insert into public.organisations (id, name)
select org, 'Commerce Test Café' from fixture
union all select other_org, 'Other Commerce Café' from fixture;
insert into public.outlets (id, organisation_id, name)
select outlet, org, 'Commerce Counter' from fixture
union all select other_outlet, other_org, 'Other Counter' from fixture;
insert into public.organisation_memberships (organisation_id, user_id, role)
select org, owner_id, 'owner' from fixture
union all select other_org, other_owner_id, 'owner' from fixture
union all select org, staff_id, 'staff' from fixture;
insert into public.outlet_assignments (organisation_id, outlet_id, user_id)
select org, outlet, staff_id from fixture;
insert into public.customers (id, organisation_id, registration_outlet_id, display_name)
select customer, org, outlet, 'Fictional Customer' from fixture;

-- Privilege boundaries and schema shape.
select ok(not has_function_privilege('anon', 'public.cafe_operator_manage_founder(text,boolean)', 'EXECUTE'),
  'guests cannot manage the founder allowlist') from fixture; -- 1
select ok(not has_function_privilege('authenticated', 'public.cafe_operator_manage_founder(text,boolean)', 'EXECUTE'),
  'signed-in accounts cannot manage the founder allowlist') from fixture; -- 2
select ok(has_function_privilege('service_role', 'public.cafe_operator_manage_founder(text,boolean)', 'EXECUTE'),
  'trusted local tooling can manage the founder allowlist') from fixture; -- 3
select ok(has_function_privilege('anon', 'public.cafe_submit_enquiry(text,text,text,text,text,text,text)', 'EXECUTE'),
  'guests can submit the write-only enquiry form') from fixture; -- 4
select ok(has_function_privilege('authenticated', 'public.cafe_submit_enquiry(text,text,text,text,text,text,text)', 'EXECUTE'),
  'signed-in accounts can submit the write-only enquiry form') from fixture; -- 5
select ok(not has_function_privilege('anon', 'public.cafe_founder_crm()', 'EXECUTE'),
  'guests cannot call the founder CRM') from fixture; -- 6
select ok(not has_function_privilege('anon', 'public.cafe_owner_subscription(uuid)', 'EXECUTE'),
  'guests cannot call owner subscription RPCs') from fixture; -- 7
select ok((
  select bool_and(c.relrowsecurity
    and not has_table_privilege('authenticated', format('%I.%I', n.nspname, c.relname), 'SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('anon', format('%I.%I', n.nspname, c.relname), 'SELECT,INSERT,UPDATE,DELETE'))
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'cafe_commerce' and c.relkind = 'r'
), 'commerce tables enable RLS with no direct API table privileges') from fixture; -- 8
select ok(not has_schema_privilege('anon', 'cafe_commerce', 'USAGE')
  and not has_schema_privilege('authenticated', 'cafe_commerce', 'USAGE'),
  'the private commerce schema is not directly usable by API roles') from fixture; -- 9
select ok((
  select bool_and(p.prosecdef and exists (
    select 1 from unnest(coalesce(p.proconfig, array[]::text[])) cfg
    where cfg in ('search_path=', 'search_path=""')
  ))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in (
    'cafe_submit_enquiry', 'cafe_operator_manage_founder', 'cafe_owner_subscription',
    'cafe_business_profile_save', 'cafe_subscription_purchase', 'cafe_subscription_cancel',
    'cafe_subscription_reactivate', 'cafe_founder_crm', 'cafe_founder_enquiry_update',
    'cafe_founder_business_review', 'cafe_founder_simulation_opt_in'
  )
), 'commerce RPCs are security definer with an empty search path') from fixture; -- 10

-- Public write-only enquiry form.
select pg_temp.anonymous();
select is(
  public.cafe_submit_enquiry('Fictional Visitor', 'fictional-visitor@example.test', 'support',
    'Please help with a fictional local rehearsal.', 'Fictional Café', '+919000000001', (select enquiry_key from fixture)) ->> 'received',
  'true', 'an anonymous visitor can submit a bounded enquiry') from fixture; -- 11
select ok((
  select count(*) = 1 and bool_and(topic = 'support' and email = 'fictional-visitor@example.test' and status = 'new')
  from cafe_commerce.enquiries where email = 'fictional-visitor@example.test'
), 'the enquiry is stored privately in the founder inbox') from fixture; -- 12
select throws_ok(
  $$select public.cafe_submit_enquiry('Fictional Visitor', 'not-an-email', 'invitation', 'A long enough message')$$,
  'P0001', 'Enter a valid email address.', 'enquiry validation rejects an invalid email') from fixture; -- 13
select throws_ok(
  $$select public.cafe_submit_enquiry('Fictional Visitor', 'fictional-visitor@example.test', 'other', 'A long enough message')$$,
  'P0001', 'Choose invitation, demo or support.', 'enquiry validation rejects an unknown topic') from fixture; -- 14
select throws_ok(
  format('select public.cafe_submit_enquiry(%L,%L,%L,repeat(%L,1501))',
    'Fictional Visitor', 'fictional-visitor@example.test', 'demo', 'x'),
  'P0001', 'Enter a message between 5 and 1500 characters.', 'enquiry validation bounds the message') from fixture; -- 15
select throws_ok(
  $$select public.cafe_submit_enquiry('Fictional Visitor', 'fictional-visitor@example.test', 'support', 'A long enough message', null, 'call now!')$$,
  'P0001', 'Enter a valid phone number or leave it blank.', 'enquiry validation checks optional phone format') from fixture; -- 16
select lives_ok(
  format('select public.cafe_submit_enquiry(%L,%L,%L,%L,null,null,%L) from generate_series(1,5)',
    'Fictional Throttle', 'fictional-throttle@example.test', 'demo', 'Please share a demo for a fictional café.',
    (select throttle_key from fixture)),
  'five enquiries from one connection key are allowed') from fixture; -- 17
select throws_ok(
  format('select public.cafe_submit_enquiry(%L,%L,%L,%L,null,null,%L)',
    'Fictional Throttle', 'fictional-throttle@example.test', 'demo', 'Please share a demo for a fictional café.',
    (select throttle_key from fixture)),
  'P0001', 'RATE_LIMITED', 'the sixth enquiry from one connection key is throttled') from fixture; -- 18
update fixture set enquiry = (select id from cafe_commerce.enquiries where email = 'fictional-visitor@example.test');

-- Founder allowlist, bootstrap and direct-call enforcement.
select lives_ok(
  $$select public.cafe_operator_manage_founder('commerce-founder@example.test', true)$$,
  'operator tooling can bootstrap a confirmed founder account') from fixture; -- 19
select ok(exists(select 1 from cafe_commerce.founder_allowlist where user_id = (select founder_id from fixture)),
  'bootstrap adds the founder to the private allowlist') from fixture; -- 20
select pg_temp.anonymous();
select throws_ok('select public.cafe_founder_crm()', '42501', 'Sign in again with your confirmed email.',
  'anonymous visitors cannot call the founder CRM') from fixture; -- 21
select pg_temp.sign_as(stranger_id, stranger_session, 'aal2') from fixture;
select throws_ok('select public.cafe_founder_crm()', '42501', 'Founder access is required.',
  'a signed-in non-founder cannot call the founder CRM') from fixture; -- 22
select pg_temp.sign_as(founder_id, founder_session, 'aal1') from fixture;
select throws_ok('select public.cafe_founder_crm()', '42501', 'MFA_REQUIRED',
  'a founder without MFA is refused') from fixture; -- 23
select pg_temp.sign_as(founder_id, founder_session, 'aal2') from fixture;
update fixture set crm = public.cafe_founder_crm();
select ok((crm ? 'enquiries') and (crm ? 'businesses') and (crm ? 'audit'),
  'an allowlisted founder with MFA reads the private CRM') from fixture; -- 24
select is(jsonb_array_length((select crm -> 'enquiries' from fixture)), 6, 'the founder inbox lists submitted enquiries'); -- 25
select ok(
  not ((select crm from fixture) ? 'customers')
  and not ((select crm from fixture) ? 'loyalty')
  and not ((select crm from fixture) ? 'orders')
  and not ((select crm from fixture) ? 'staff'),
  'the founder CRM payload excludes staff, customer, loyalty and order data') from fixture; -- 26
select is((
  select b ->> 'simulation_enabled'
  from jsonb_array_elements((select crm -> 'businesses' from fixture)) b
  where b ->> 'id' = (select org::text from fixture)
), 'false', 'local simulation is off by default for a business') from fixture; -- 27
select is(
  public.cafe_founder_enquiry_update((select enquiry from fixture), 'in_review', 'Replied in local rehearsal') ->> 'status',
  'in_review', 'the founder updates an enquiry status and note') from fixture; -- 28
select ok(exists(select 1 from cafe_commerce.audit_events e
  where e.action = 'enquiry_updated' and e.entity_id = (select enquiry from fixture)),
  'an enquiry status change is audited') from fixture; -- 29
select pg_temp.sign_as(stranger_id, stranger_session, 'aal2') from fixture;
select throws_ok(
  format('select public.cafe_founder_enquiry_update(%L,%L,%L)', (select enquiry from fixture), 'resolved', 'Not allowed'),
  '42501', 'Founder access is required.', 'a non-founder cannot update enquiries') from fixture; -- 30

-- Owner subscription read boundaries, profile validation and default-off simulation.
select pg_temp.anonymous();
select throws_ok(format('select public.cafe_owner_subscription(%L)', (select org from fixture)),
  '42501', 'Sign in again with your confirmed email.', 'guests cannot read owner subscription details') from fixture; -- 31
select pg_temp.sign_as(owner_id, owner_session, 'aal1') from fixture;
select throws_ok(format('select public.cafe_owner_subscription(%L)', (select org from fixture)),
  '42501', 'MFA_REQUIRED', 'an owner without MFA cannot read subscription details') from fixture; -- 32
select pg_temp.sign_as(staff_id, staff_session, 'aal2') from fixture;
select throws_ok(format('select public.cafe_owner_subscription(%L)', (select org from fixture)),
  '42501', 'Access to this café or outlet is unavailable.', 'staff cannot read owner subscription details') from fixture; -- 33
select pg_temp.sign_as(other_owner_id, other_owner_session, 'aal2') from fixture;
select throws_ok(format('select public.cafe_owner_subscription(%L)', (select org from fixture)),
  '42501', 'Access to this café or outlet is unavailable.', 'another owner cannot read this business subscription') from fixture; -- 34
select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
select is(public.cafe_owner_subscription(null) -> 'organisation' ->> 'id', (select org::text from fixture),
  'an owner loads their own organisation by default') from fixture; -- 35
select is(jsonb_array_length(public.cafe_owner_subscription(null) -> 'organisations'), 1,
  'the organisation chooser lists only owned businesses') from fixture; -- 36
select is(public.cafe_owner_subscription((select org from fixture)) ->> 'simulation_enabled', 'false',
  'simulation opt-in is off by default for the owner') from fixture; -- 37
select is(jsonb_array_length(public.cafe_owner_subscription((select org from fixture)) -> 'plans'), 2,
  'the owner sees active seeded monthly plans') from fixture; -- 38
select is((public.cafe_owner_subscription((select org from fixture)) -> 'plans' -> 0 ->> 'monthly_paise')::bigint, 99900::bigint,
  'the first plan price is stored authoritatively in paise') from fixture; -- 39
select throws_ok(
  format('select public.cafe_business_profile_save(%L,%L,%L,%L,%L,%L)',
    (select org from fixture), 'Fictional Commerce Café', 'fictional-owner@example.test', '+919000000001', 'not-a-gstin', '12 Fiction Lane'),
  'P0001', 'Enter GSTIN in the 15-character format or leave it blank. Format checking does not verify it with GST records.',
  'business profile rejects a malformed GSTIN') from fixture; -- 40
select throws_ok(
  format('select public.cafe_business_profile_save(%L,%L,%L,null,null,null)',
    (select org from fixture), '   ', 'fictional-owner@example.test'),
  'P0001', 'Enter a legal business name up to 120 characters.', 'business profile requires a legal name') from fixture; -- 41
select throws_ok(
  format('select public.cafe_business_profile_save(%L,%L,%L,null,null,null)',
    (select org from fixture), 'Fictional Commerce Café', 'not-an-email'),
  'P0001', 'Enter a valid email address.', 'business profile validates its contact email') from fixture; -- 42
select is(
  public.cafe_business_profile_save((select org from fixture), 'Fictional Commerce Café', 'fictional-owner@example.test',
    '+919000000001', ' 00aaaaa0000a1z0 ', '12 Fiction Lane') ->> 'gstin',
  '00AAAAA0000A1Z0', 'GSTIN is trimmed, uppercased and format-checked') from fixture; -- 43
select is(
  public.cafe_owner_subscription((select org from fixture)) -> 'profile' ->> 'gstin_format_only',
  'true', 'the profile explicitly labels GSTIN as format-only rather than verified') from fixture; -- 44
select is((select count(*) from cafe_commerce.business_profiles where organisation_id = (select org from fixture)), 1::bigint,
  'the business profile is saved once') from fixture; -- 45
select ok(exists(select 1 from cafe_commerce.audit_events e
  where e.organisation_id = (select org from fixture) and e.action = 'business_profile_saved'),
  'saving business details is audited') from fixture; -- 46
select pg_temp.sign_as(staff_id, staff_session, 'aal2') from fixture;
select throws_ok(
  format('select public.cafe_business_profile_save(%L,%L,%L,null,null,null)',
    (select org from fixture), 'Fictional Commerce Café', 'fictional-owner@example.test'),
  '42501', 'Access to this café or outlet is unavailable.', 'staff cannot save owner business details') from fixture; -- 47
select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
select throws_ok(
  format('select public.cafe_subscription_purchase(%L,%L,%L)', (select org from fixture), 'single-outlet', (select req1 from fixture)),
  'P0001', 'Local simulation is not enabled for this business.', 'a purchase is refused until simulation is explicitly enabled') from fixture; -- 48
select is((select count(*) from cafe_commerce.purchases where organisation_id = (select org from fixture)), 0::bigint,
  'a refused purchase records no history') from fixture; -- 49
select pg_temp.sign_as(founder_id, founder_session, 'aal2') from fixture;
select is(public.cafe_founder_simulation_opt_in((select org from fixture), true) ->> 'enabled', 'true',
  'an allowlisted founder with MFA can enable local simulation') from fixture; -- 50
select pg_temp.sign_as(owner_id, owner_session, 'aal1') from fixture;
select throws_ok(
  format('select public.cafe_subscription_purchase(%L,%L,%L)', (select org from fixture), 'single-outlet', (select req1 from fixture)),
  '42501', 'MFA_REQUIRED', 'an owner without MFA cannot start a simulated purchase') from fixture; -- 51
select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
update fixture set purchase1 = public.cafe_subscription_purchase(org, 'single-outlet', req1);
select is((select (purchase1 -> 'purchase' ->> 'amount_paise')::bigint from fixture), 99900::bigint,
  'the purchase amount comes from the authoritative plan in paise') from fixture; -- 52
select is((select purchase1 -> 'purchase' ->> 'simulation' from fixture), 'true',
  'the purchase is explicitly recorded as a simulation') from fixture; -- 53
select is((select purchase1 ->> 'replayed' from fixture), 'false',
  'the first purchase is not marked as replayed') from fixture; -- 54
select is((select count(*) from cafe_commerce.purchases where organisation_id = (select org from fixture)), 1::bigint,
  'one simulated purchase row is recorded') from fixture; -- 55
select is((select status from cafe_commerce.subscriptions where organisation_id = (select org from fixture)), 'active',
  'the simulation creates an active monthly plan') from fixture; -- 56
select ok((
  public.cafe_owner_subscription((select org from fixture)) -> 'subscription' ->> 'plan_code' = 'single-outlet'
  and jsonb_array_length(public.cafe_owner_subscription((select org from fixture)) -> 'purchases') = 1
), 'the owner sees the active plan and purchase history') from fixture; -- 57
select ok((
  (public.cafe_owner_subscription((select org from fixture)) -> 'subscription' ->> 'current_period_end')::timestamptz
  > (public.cafe_owner_subscription((select org from fixture)) -> 'subscription' ->> 'started_at')::timestamptz
), 'the simulated monthly period has a valid end after its start') from fixture; -- 58
update fixture set purchase2 = public.cafe_subscription_purchase(org, 'single-outlet', req1);
select is((select purchase2 -> 'purchase' ->> 'id' from fixture), (select purchase1 -> 'purchase' ->> 'id' from fixture),
  'replaying the same request returns the original purchase') from fixture; -- 59
select is((select purchase2 ->> 'replayed' from fixture), 'true',
  'a replayed request is identified as a replay') from fixture; -- 60
select is((select count(*) from cafe_commerce.purchases where organisation_id = (select org from fixture)), 1::bigint,
  'a replay does not create a second purchase') from fixture; -- 61
select throws_ok(
  format('select public.cafe_subscription_purchase(%L,%L,%L)', (select org from fixture), 'multi-outlet', (select req1 from fixture)),
  'P0001', 'REQUEST_CONFLICT', 'the same request id with a different plan conflicts') from fixture; -- 62
select throws_ok(
  format('select public.cafe_subscription_purchase(%L,%L,%L)', (select org from fixture), 'not-a-plan', (select req2 from fixture)),
  'P0001', 'That plan is unavailable.', 'an unknown plan is refused') from fixture; -- 63
select throws_ok(
  format('select public.cafe_subscription_purchase(%L,%L,%L)', (select org from fixture), 'multi-outlet', (select req2 from fixture)),
  'P0001', 'Cancel the active simulated plan before starting another.', 'an active plan blocks a second purchase') from fixture; -- 64
select is(public.cafe_subscription_cancel((select org from fixture)) ->> 'status', 'cancelled',
  'the owner cancels the simulated plan') from fixture; -- 65
select is(public.cafe_subscription_cancel((select org from fixture)) ->> 'status', 'cancelled',
  'cancelling again is idempotent') from fixture; -- 66
select is(public.cafe_owner_subscription((select org from fixture)) -> 'subscription' ->> 'status', 'cancelled',
  'a cancelled plan remains visible with its period and history') from fixture; -- 67
select is(public.cafe_subscription_reactivate((select org from fixture)) ->> 'status', 'active',
  'the owner reactivates the simulated plan') from fixture; -- 68
select is(public.cafe_subscription_reactivate((select org from fixture)) ->> 'status', 'active',
  'reactivating again is idempotent') from fixture; -- 69
select public.cafe_subscription_cancel((select org from fixture)) is not null;
update fixture set purchase2 = public.cafe_subscription_purchase(org, 'multi-outlet', req2);
select is((select (purchase2 -> 'purchase' ->> 'amount_paise')::bigint from fixture), 199900::bigint,
  'a new purchase uses the second plan price from the database') from fixture; -- 70
select is((select count(*) from cafe_commerce.purchases where organisation_id = (select org from fixture)), 2::bigint,
  'a cancelled plan can be replaced while purchase history is retained') from fixture; -- 71
select pg_temp.sign_as(staff_id, staff_session, 'aal2') from fixture;
select throws_ok(format('select public.cafe_subscription_cancel(%L)', (select org from fixture)),
  '42501', 'Access to this café or outlet is unavailable.', 'staff cannot cancel an owner plan') from fixture; -- 72
select pg_temp.sign_as(other_owner_id, other_owner_session, 'aal2') from fixture;
select throws_ok(
  format('select public.cafe_subscription_purchase(%L,%L,%L)', (select org from fixture), 'single-outlet', gen_random_uuid()),
  '42501', 'Access to this café or outlet is unavailable.', 'another owner cannot purchase a plan for this business') from fixture; -- 73

-- Founder business review and opt-in changes.
select pg_temp.sign_as(founder_id, founder_session, 'aal2') from fixture;
update fixture set crm = public.cafe_founder_crm();
select is((
  select b -> 'profile' ->> 'legal_name'
  from jsonb_array_elements((select crm -> 'businesses' from fixture)) b
  where b ->> 'id' = (select org::text from fixture)
), 'Fictional Commerce Café', 'the founder sees the commercial business profile') from fixture; -- 74
select is((
  select jsonb_array_length(b -> 'purchases')
  from jsonb_array_elements((select crm -> 'businesses' from fixture)) b
  where b ->> 'id' = (select org::text from fixture)
), 2, 'the founder sees business purchase records') from fixture; -- 75
select is((
  select b ->> 'simulation_enabled'
  from jsonb_array_elements((select crm -> 'businesses' from fixture)) b
  where b ->> 'id' = (select org::text from fixture)
), 'true', 'the founder sees the explicit simulation opt-in state') from fixture; -- 76
select is(
  public.cafe_founder_business_review((select org from fixture), 'reviewed', 'Local rehearsal review only. GSTIN is format checked, not verified.') ->> 'status',
  'reviewed', 'the founder records a manual business review') from fixture; -- 77
select ok(exists(select 1 from cafe_commerce.audit_events e
  where e.organisation_id = (select org from fixture) and e.action = 'business_reviewed'),
  'the manual business review is audited') from fixture; -- 78
select is(public.cafe_founder_simulation_opt_in((select org from fixture), false) ->> 'enabled', 'false',
  'the founder can turn simulation opt-in off again') from fixture; -- 79
select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
select throws_ok(
  format('select public.cafe_subscription_purchase(%L,%L,gen_random_uuid())', (select org from fixture), 'single-outlet'),
  'P0001', 'Local simulation is not enabled for this business.', 'purchases are blocked again after opt-in is removed') from fixture; -- 80
select public.cafe_business_profile_save(
  (select org from fixture), 'Fictional Commerce Café Updated', 'fictional-owner@example.test',
  '+919000000001', ' 00aaaaa0000a1z0 ', '12 Fiction Lane');
select is((select count(*) from cafe_commerce.business_reviews where organisation_id = (select org from fixture)), 0::bigint,
  'saving changed business details clears the stale manual business review') from fixture; -- 81

-- The founder's note reaches the owner only while the details need changes.
select pg_temp.sign_as(founder_id, founder_session, 'aal2') from fixture;
select public.cafe_founder_business_review((select org from fixture), 'needs_changes', 'Use the name on the registration certificate.');
select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
select is(public.cafe_owner_subscription((select org from fixture)) -> 'review',
  '{"status":"needs_changes","notes":"Use the name on the registration certificate."}'::jsonb,
  'the owner sees what the founder asked them to change, and not who wrote it') from fixture; -- 82
select pg_temp.sign_as(founder_id, founder_session, 'aal2') from fixture;
select public.cafe_founder_business_review((select org from fixture), 'reviewed', 'Founder only.');
select is((select b -> 'review' ->> 'notes' from jsonb_array_elements(public.cafe_founder_crm() -> 'businesses') b
  where b ->> 'id' = (select org::text from fixture)), 'Founder only.', 'the founder still reads every note') from fixture; -- 83
select pg_temp.sign_as(owner_id, owner_session, 'aal2') from fixture;
select is(public.cafe_owner_subscription((select org from fixture)) -> 'review' ->> 'status', 'reviewed', 'the owner sees the review result') from fixture; -- 84
select is(public.cafe_owner_subscription((select org from fixture)) -> 'review' ->> 'notes', null, 'a note on any other result is not sent to the owner') from fixture; -- 85

select * from finish();
rollback;
