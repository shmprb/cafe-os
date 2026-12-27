begin;
set local search_path = public, extensions;
select plan(41);

create temporary table f as
select gen_random_uuid() org, gen_random_uuid() rival, gen_random_uuid() shop, gen_random_uuid() owner_id, gen_random_uuid() owner_session,
 gen_random_uuid() partner, gen_random_uuid() partner_session, gen_random_uuid() rival_id, gen_random_uuid() rival_session,
 gen_random_uuid() waiter, gen_random_uuid() waiter_session,
 gen_random_uuid() r_dish, gen_random_uuid() r_reward, gen_random_uuid() r_table, gen_random_uuid() r_outlet,
 null::uuid dish, null::uuid reward, null::uuid tbl, null::uuid outlet, null::uuid version;
create function pg_temp.sign_as(actor uuid, session_id uuid, aal text) returns void language sql as $$
 select set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'session_id', session_id, 'aal', aal, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.logged(name text) returns integer language sql as $$
 select count(*)::int from public.cafe_audit_events e, f where e.organisation_id=f.org and e.action=name
$$;
insert into auth.users(id,email,email_confirmed_at) select owner_id,'once-owner@example.test',now() from f union all select partner,'once-partner@example.test',now() from f
union all select rival_id,'once-rival@example.test',now() from f union all select waiter,'once-waiter@example.test',now() from f;
insert into auth.sessions(id,user_id) select owner_session,owner_id from f union all select partner_session,partner from f
union all select rival_session,rival_id from f union all select waiter_session,waiter from f;
select pg_temp.sign_as(owner_id,owner_session,'aal2') from f;
insert into public.organisations(id,name,ready) select org,'Add once',true from f union all select rival,'Next door',true from f;
insert into public.organisation_memberships(organisation_id,user_id,role) select org,owner_id,'owner' from f union all select org,partner,'owner' from f
union all select rival,rival_id,'owner' from f union all select org,waiter,'staff' from f;
insert into public.outlets(organisation_id,id,name,numbering) select org,shop,'Counter','unique' from f;
insert into public.outlet_assignments(organisation_id,outlet_id,user_id) select org,shop,waiter from f;

-- Menu items.
update f set dish=public.cafe_menu_manage(org,'save',null,'Soup','Of the day','Starters',18000,true,r_dish);
select is(public.cafe_menu_manage(org,'save',null,'Soup','Of the day','Starters',18000,true,r_dish),dish,'saving a new dish again gives the same dish') from f;
select is(public.cafe_menu_manage(org,'save',null,'  Soup ',' Of the day','Starters ',18000,null,r_dish),dish,'spaces around the words do not make it another request') from f;
select is((select count(*)::int from public.menu_items m where m.organisation_id=f.org),1,'the menu has it once') from f;
select is(pg_temp.logged('menu_saved'),1,'the activity list has it once');
select is((select request_id from public.cafe_audit_events e where e.organisation_id=f.org and e.action='menu_saved'),r_dish,'the activity list keeps the submission id') from f;
select throws_ok(format('select public.cafe_menu_manage(%L,%L,null,%L,%L,%L,19000,true,%L)',org,'save','Soup','Of the day','Starters',r_dish),'P0001','REQUEST_CONFLICT','the same id cannot carry another price') from f;
select throws_ok(format('select public.cafe_reward(%L,%L,null,%L,%L,500,20000,%L)',org,'save','Tea','Regular',r_dish),'P0001','REQUEST_CONFLICT','nor another kind of record') from f;
select throws_ok(format('select public.cafe_menu_manage(%L,%L,null,%L,%L,%L,18000)',org,'save','Soup','','Starters'),'P0001','A submission ID is required.','an add without an id is refused') from f;
select isnt(public.cafe_menu_manage(org,'save',null,'Soup','Of the day','Starters',18000,true,gen_random_uuid()),dish,'two dishes may share a name when they are asked for twice') from f;
select is(public.cafe_menu_manage(org,'save',dish,'Soup','Of the day','Starters',21000,true),dish,'a change to a dish needs no id') from f;
select is(public.cafe_menu_manage(org,'save',null,'Soup','Of the day','Starters',18000,true,r_dish),dish,'a very late repeat of the first request is still recognised') from f;
select is((select price_paise from public.menu_items where id=dish),21000::bigint,'and does not undo the later change') from f;
select is(public.cafe_menu_manage(org,'pause',dish),dish,'a dish can be paused') from f;
select is(public.cafe_menu_manage(org,'save',null,'Soup','Of the day','Starters',18000,true,r_dish),dish,'a repeat after that gives the dish') from f;
select is((select active from public.menu_items where id=dish),false,'and leaves it paused') from f;

-- Rewards.
update f set reward=public.cafe_reward(org,'save',null,'Tea','Regular',500,20000,r_reward);
update f set version=(select current_version from public.loyalty_rewards where id=reward);
select is(public.cafe_reward(org,'save',null,'Tea','Regular',500,20000,r_reward),reward,'saving a new reward again gives the same reward') from f;
select is((select count(*)::int from public.loyalty_rewards w where w.organisation_id=f.org),1,'there is one reward') from f;
select is((select count(*)::int from public.loyalty_reward_versions w where w.organisation_id=f.org),1,'with one version') from f;
select is(pg_temp.logged('reward_save'),1,'recorded once');
select throws_ok(format('select public.cafe_reward(%L,%L,null,%L,%L,400,20000,%L)',org,'save','Tea','Regular',r_reward),'P0001','REQUEST_CONFLICT','the same id cannot carry another cost') from f;
select throws_ok(format('select public.cafe_reward(%L,%L,null,%L,%L,500,20000)',org,'save','Tea','Regular'),'P0001','A submission ID is required.','a new reward without an id is refused') from f;
select is(public.cafe_reward(org,'save',reward,'Tea','Regular',500,20000),reward,'saving the same terms again is accepted') from f;
select is((select current_version from public.loyalty_rewards where id=reward),version,'and makes no new version, so open requests stay open') from f;
select is(public.cafe_reward(org,'save',reward,'Tea','Regular',600,20000),reward,'new terms are accepted') from f;
select isnt((select current_version from public.loyalty_rewards where id=reward),version,'and make a new version') from f;
select is(public.cafe_reward(org,'save',null,'Tea','Regular',500,20000,r_reward),reward,'a very late repeat is recognised') from f;
select is((select t.cost from public.loyalty_rewards w join public.loyalty_reward_versions t on t.id=w.current_version where w.id=reward),600,'and does not bring the old terms back') from f;
select throws_ok(format('select public.cafe_reward(%L,%L,%L,%L,%L,500,20000)',org,'save',gen_random_uuid(),'Tea','Regular'),'P0001','Reward unavailable.','a reward that does not exist cannot be changed') from f;

-- Tables and outlets could not double, but a repeat was told the name was taken.
update f set tbl=public.cafe_manage_table(org,'add',null,shop,'Window',r_table);
select is(public.cafe_manage_table(org,'add',null,shop,'Window',r_table),tbl,'saving a new table again gives the same table') from f;
select throws_ok(format('select public.cafe_manage_table(%L,%L,null,%L,%L,%L)',org,'add',shop,'Window',gen_random_uuid()),'P0001','A table with this name already exists at the outlet.','a second table with that name is still refused') from f;
select throws_ok(format('select public.cafe_manage_table(%L,%L,null,%L,%L)',org,'add',shop,'Door'),'P0001','A submission ID is required.','a new table without an id is refused') from f;
update f set outlet=public.cafe_manage_team(org,'add_outlet',null,null,'Riverside','daily',true,r_outlet);
select is(public.cafe_manage_team(org,'add_outlet',null,null,'Riverside','daily',true,r_outlet),outlet,'saving a new outlet again gives the same outlet') from f;
select throws_ok(format('select public.cafe_manage_team(%L,%L,null,null,%L,%L,true,%L)',org,'add_outlet','Riverside','daily',gen_random_uuid()),'23505',null,'a second outlet with that name is still refused') from f;
select throws_ok(format('select public.cafe_manage_team(%L,%L,null,null,%L,%L)',org,'add_outlet','Lakeside','daily'),'P0001','A submission ID is required.','a new outlet without an id is refused') from f;
select is(pg_temp.logged('table_added')+pg_temp.logged('add_outlet'),2,'each is recorded once');

-- Other people.
select pg_temp.sign_as(partner,partner_session,'aal2') from f;
select throws_ok(format('select public.cafe_menu_manage(%L,%L,null,%L,%L,%L,18000,true,%L)',org,'save','Soup','Of the day','Starters',r_dish),'P0001','REQUEST_CONFLICT','another owner cannot reuse the id') from f;
select pg_temp.sign_as(waiter,waiter_session,'aal1') from f;
select throws_ok(format('select public.cafe_menu_manage(%L,%L,null,%L,%L,%L,18000,true,%L)',org,'save','Soup','Of the day','Starters',r_dish),'42501',null,'staff cannot learn anything from it') from f;
select pg_temp.sign_as(rival_id,rival_session,'aal2') from f;
select isnt(public.cafe_menu_manage(rival,'save',null,'Soup','Of the day','Starters',18000,true,r_dish),dish,'the same id at another restaurant is another request') from f;
select throws_ok(format('select public.cafe_menu_manage(%L,%L,%L,%L,%L,%L,18000)',rival,'save',dish,'Soup','','Starters'),'P0001','Menu item unavailable.','a dish of another restaurant cannot be changed') from f;
select ok(not has_function_privilege('anon','public.cafe_menu_manage(uuid,text,uuid,text,text,text,bigint,boolean,uuid)','EXECUTE') and not has_function_privilege('anon','public.cafe_reward(uuid,text,uuid,text,text,integer,bigint,uuid)','EXECUTE')
 and not has_function_privilege('anon','public.cafe_manage_table(uuid,text,uuid,uuid,text,uuid)','EXECUTE') and not has_function_privilege('anon','public.cafe_manage_team(uuid,text,uuid,uuid[],text,text,boolean,uuid)','EXECUTE'),'visitors cannot call any of them');
select is((select count(*)::int from pg_proc where pronamespace='public'::regnamespace and proname in ('cafe_menu_manage','cafe_reward','cafe_manage_table','cafe_manage_team')),4,'the earlier forms are gone');
select * from finish();
rollback;
