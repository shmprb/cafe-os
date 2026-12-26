begin;
set local search_path=public,extensions;
select plan(56);

create temporary table admin_fixture as select gen_random_uuid() founder_id,gen_random_uuid() founder_session,
  gen_random_uuid() owner_id,gen_random_uuid() owner_session,gen_random_uuid() staff_id,gen_random_uuid() staff_session,
  gen_random_uuid() member_id,gen_random_uuid() member_session,gen_random_uuid() cafe1,gen_random_uuid() cafe2,
  gen_random_uuid() outlet,gen_random_uuid() customer,null::jsonb directory;
insert into auth.users(id,email,email_confirmed_at)
select founder_id,'admin-founder@example.test',now() from admin_fixture union all
select owner_id,'admin-owner@example.test',now() from admin_fixture union all
select staff_id,'admin-staff@example.test',now() from admin_fixture union all
select member_id,'admin-member@example.test',now() from admin_fixture;
insert into auth.sessions(id,user_id)
select founder_session,founder_id from admin_fixture union all select owner_session,owner_id from admin_fixture union all
select staff_session,staff_id from admin_fixture union all select member_session,member_id from admin_fixture;
create function pg_temp.admin_sign(actor uuid,session uuid,aal text) returns void language plpgsql as $$begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'session_id',session,'aal',aal,'role','authenticated')::text,true);
end$$;
insert into public.organisations(id,name,created_at,active)
select cafe1,'Phase1 Admin Fixture First',now(),true from admin_fixture union all
select cafe2,'Phase1 Admin Fixture Second',now()-interval '1 day',false from admin_fixture;
insert into public.outlets(id,organisation_id,name) select outlet,cafe1,'Fictional counter' from admin_fixture;
insert into public.organisation_memberships(organisation_id,user_id,role)
select cafe1,owner_id,'owner' from admin_fixture union all select cafe1,staff_id,'staff' from admin_fixture;
insert into public.customers(id,organisation_id,registration_outlet_id,display_name)
select customer,cafe1,outlet,'Private fictional member name' from admin_fixture;
insert into cafe_commerce.business_profiles(organisation_id,legal_name,contact_email,updated_by)
select cafe1,'Fictional admin legal business','fictional-business@example.test',owner_id from admin_fixture;

select ok(not has_schema_privilege('authenticated','cafe_admin','USAGE'),'private admin schema inaccessible'); -- 1
select ok(not has_table_privilege('authenticated','cafe_admin.admin_accounts','SELECT,INSERT,UPDATE,DELETE'),'accounts have no direct authenticated grants'); -- 2
select ok(not has_table_privilege('authenticated','cafe_admin.audit_events','SELECT,INSERT,UPDATE,DELETE'),'audit has no direct authenticated grants'); -- 3
select ok(not has_function_privilege('anon','public.cafe_admin_access()','EXECUTE'),'anon cannot call admin access'); -- 4
select ok(not has_function_privilege('anon','public.cafe_admin_business_list(text,text,text,timestamptz,uuid,integer)','EXECUTE'),'anon cannot read directory'); -- 5
select ok(not has_function_privilege('anon','public.cafe_admin_business_detail(uuid)','EXECUTE'),'anon cannot read profiles'); -- 6
select ok((select bool_and(p.prosecdef and exists(select 1 from unnest(p.proconfig) c where c in ('search_path=','search_path=""'))) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('cafe_admin_access','cafe_admin_overview','cafe_admin_business_list','cafe_admin_business_detail')),'RPCs security definer with empty search path'); -- 7
select lives_ok($$select public.cafe_operator_manage_founder('admin-founder@example.test',true)$$,'trusted founder provisioning remains functional'); -- 8
select ok(exists(select from cafe_admin.admin_accounts where user_id=(select founder_id from admin_fixture) and active and role='super_admin'),'founder membership synchronized'); -- 9
select pg_temp.admin_sign(owner_id,owner_session,'aal2') from admin_fixture;
select throws_ok('select public.cafe_admin_access()','42501','Founder access is required.','owner denied'); -- 10
select throws_ok('select public.cafe_admin_overview()','42501','Founder access is required.','owner cannot see metrics'); -- 11
select pg_temp.admin_sign(staff_id,staff_session,'aal2') from admin_fixture;
select throws_ok('select public.cafe_admin_business_list()','42501','Founder access is required.','staff denied'); -- 12
select throws_ok($$select public.cafe_admin_business_list('','active','unsubmitted')$$,
  '42501','Founder access is required.','staff cannot list active businesses without profiles');
select pg_temp.admin_sign(member_id,member_session,'aal2') from admin_fixture;
select throws_ok(format('select public.cafe_admin_business_detail(%L)',(select cafe1 from admin_fixture)),'42501','Founder access is required.','member denied'); -- 13
select pg_temp.admin_sign(founder_id,founder_session,'aal1') from admin_fixture;
select throws_ok('select public.cafe_admin_access()','42501','MFA_REQUIRED','founder requires MFA'); -- 14
select throws_ok($$select public.cafe_admin_business_list('','active','unsubmitted')$$,
  '42501','MFA_REQUIRED','filtered directory requires founder MFA');
select pg_temp.admin_sign(founder_id,founder_session,'aal2') from admin_fixture;
select is(public.cafe_admin_access()->>'role','super_admin','verified founder has Phase 1 role'); -- 15
select is(public.cafe_admin_overview()->>'revenue_status','not_connected','simulated data not real revenue'); -- 16
select ok((public.cafe_admin_overview()->>'businesses')::bigint >= 2,'overview includes businesses'); -- 17
update admin_fixture set directory=public.cafe_admin_business_list('Phase1 Admin Fixture','all','all',null,null,1);
select is(jsonb_array_length((select directory->'items' from admin_fixture)),1,'directory is server paginated'); -- 18
select is((select directory->'items'->0->>'id' from admin_fixture),(select cafe1::text from admin_fixture),'newest business first'); -- 19
select ok((select directory->'next' is not null and directory->'next'<>'null'::jsonb from admin_fixture),'cursor returned'); -- 20
select is(public.cafe_admin_business_list('Phase1 Admin Fixture','all','all',(select (directory->'next'->>'at')::timestamptz from admin_fixture),(select (directory->'next'->>'id')::uuid from admin_fixture),1)->'items'->0->>'id',(select cafe2::text from admin_fixture),'next cursor finds inactive business without duplication'); -- 21
select is(public.cafe_admin_business_list('Phase1 Admin Fixture','inactive')->'items'->0->>'id',(select cafe2::text from admin_fixture),'inactive filter includes inactive organisations'); -- 22
select is(public.cafe_admin_business_list('Phase1 Admin Fixture','all','unsubmitted')->'items'->0->>'id',(select cafe2::text from admin_fixture),'review filter distinguishes unsubmitted'); -- 23
select throws_ok('select public.cafe_admin_business_list(p_limit=>51)','22023','Invalid directory filters.','direct caller cannot exceed page size'); -- 24
select ok(not ((select directory->'items'->0 from admin_fixture) ? 'contact_email'),'directory excludes contact records'); -- 25
select is(public.cafe_admin_business_detail((select cafe1 from admin_fixture))->'profile'->>'contact_email','fictional-business@example.test','profile reads authorized business contact'); -- 26
select ok(not ((public.cafe_admin_business_detail((select cafe1 from admin_fixture)))::text like '%Private fictional member name%'),'profile excludes individual loyalty member data'); -- 27
select ok(exists(select from cafe_admin.audit_events where organisation_id=(select cafe1 from admin_fixture) and action='business_profile_viewed' and actor_id=(select founder_id from admin_fixture)),'sensitive profile access recorded'); -- 28
select throws_ok($$select public.cafe_operator_manage_founder('admin-founder@example.test',false)$$,'23514','Provision a replacement founder first.','cannot remove last founder'); -- 32
select ok(exists(select from cafe_commerce.founder_allowlist where user_id=(select founder_id from admin_fixture)),'removal rolled back'); -- 33
select throws_ok('select public.cafe_admin_overview(1)','22023','Invalid reporting period.','bounded periods only'); -- 34
select ok((public.cafe_admin_overview(7)->>'registrations')::integer>=2,'current registrations include inactive businesses'); -- 35
select is(jsonb_array_length(public.cafe_admin_business_list('Phase1 Admin Fixture %')->'items'),0,'literal search characters'); -- 36
select is(public.cafe_admin_business_list('admin legal business')->'items'->0->>'id',(select cafe1::text from admin_fixture),'search finds legal name'); -- 37
select is(public.cafe_admin_business_list((select cafe2::text from admin_fixture))->'items'->0->>'id',(select cafe2::text from admin_fixture),'exact business ID search'); -- 38

-- Two active businesses without profiles share a registration time. The other
-- fixtures are inactive or have a submitted profile without a review.
insert into public.organisations(id,name,created_at,active) values
  ('d0000000-0000-4000-a000-000000000001','Directory Alpha',now(),true),
  ('d0000000-0000-4000-a000-000000000002','Directory Beta',now(),true);
insert into public.outlets(organisation_id,name) values ('d0000000-0000-4000-a000-000000000002','Test branch');
insert into public.organisation_memberships(organisation_id,user_id,role)
select 'd0000000-0000-4000-a000-000000000002',staff_id,'staff' from admin_fixture;
select throws_ok($$select public.cafe_admin_business_list('','active','unsubmitted',now())$$,
  '22023','Invalid directory filters.','filtered directory rejects a partial cursor');
select throws_ok($$select public.cafe_admin_business_list('','active','unsubmitted',p_limit=>51)$$,
  '22023','Invalid directory filters.','filtered directory enforces the page cap');
update admin_fixture set directory=public.cafe_admin_business_list('  ','active','unsubmitted',p_limit=>1);
select is((select directory->'items' from admin_fixture),jsonb_build_array(jsonb_build_object(
  'id','d0000000-0000-4000-a000-000000000002','name','Directory Beta','created_at',now(),'active',true,
  'legal_name',null,'review_status','unsubmitted','outlets',1,'staff_count',1,'simulated_plan_status',null)),
  'blank search returns the exact directory fields, counts and newest ID');
select is((select directory->'next' from admin_fixture),
  jsonb_build_object('at',now(),'id','d0000000-0000-4000-a000-000000000002'),'cursor uses the last visible row');
update admin_fixture set directory=public.cafe_admin_business_list('','active','unsubmitted',
  (directory->'next'->>'at')::timestamptz,(directory->'next'->>'id')::uuid,1);
select is((select directory->'items'->0->>'name' from admin_fixture),'Directory Alpha','next page breaks ties by ID');
select is((select directory->'next' from admin_fixture),'null'::jsonb,'last full page has no cursor');
select is(public.cafe_admin_business_list('Alpha','active','unsubmitted')->'items',
  (select directory->'items' from admin_fixture),'nonempty search still narrows the result');
select is(public.cafe_admin_business_list('','inactive','unsubmitted')->'items'->0->>'id',
  (select cafe2::text from admin_fixture),'inactive businesses remain separately filterable');
select is(public.cafe_admin_business_list('','active','pending')->'items'->0->>'id',
  (select cafe1::text from admin_fixture),'a submitted profile without review is pending');
select is(public.cafe_admin_business_list('','active','unsubmitted',now(),'d0000000-0000-4000-a000-000000000001')->'items',
  '[]'::jsonb,'no results after the final row');

select lives_ok('select public.cafe_founder_crm()','existing inbox still works'); -- 39
select ok(exists(select from cafe_admin.audit_events where action='founder_inbox_viewed' and actor_id=(select founder_id from admin_fixture)),'legacy sensitive read audited'); -- 40
delete from cafe_admin.role_capabilities where capability='admin.access';
select throws_ok('select public.cafe_admin_business_list()','42501','Founder access is required.','removal of access capability also blocks direct reads'); -- 41
insert into cafe_admin.role_capabilities values('super_admin','admin.access');
update auth.sessions set not_after=now()-interval '1 hour' where id=(select founder_session from admin_fixture);
select throws_ok('select public.cafe_admin_overview()','42501','Sign in again with your confirmed email.','expired session denied'); -- 42
update auth.sessions set not_after=null where id=(select founder_session from admin_fixture);
select ok(not has_function_privilege('anon','public.cafe_admin_overview(integer)','EXECUTE'),'guests cannot read metrics'); -- 43
select ok(not has_function_privilege('authenticated','cafe_admin.cafe_founder_crm()','EXECUTE'),'legacy implementation is private'); -- 44
insert into auth.users(id,email,email_confirmed_at) values(gen_random_uuid(),'backup-founder@example.test',now());
select public.cafe_operator_manage_founder('backup-founder@example.test',true);
update cafe_admin.admin_accounts set active=false where user_id=(select founder_id from admin_fixture);
select throws_ok('select public.cafe_founder_crm()','42501','Founder access is required.','old CRM cannot bypass current admin revocation'); -- 29
select throws_ok('select public.cafe_admin_access()','42501','Founder access is required.','revoked admin denied without new claims'); -- 30
select lives_ok($$select public.cafe_operator_manage_founder('admin-founder@example.test',false)$$,'trusted founder revocation retained'); -- 31
select * from finish();
rollback;
