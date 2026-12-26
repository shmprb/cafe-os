import {checkLocal} from "../../scripts/private.mjs";
import {execFileSync} from "node:child_process"
import {Client} from 'pg'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

const run=(args,opts={})=>execFileSync('docker',['exec','-i',checkLocal().container,...args],{maxBuffer:10000000,...opts})

// Keep the backup in memory. The source will revoke staff and withdraw the member after this point.
export async function captureSnapshot(fixture,cafe,employee,owner,buyer) {
  assert.match(fixture,/^cafe_test_[0-9a-f]{32}$/)
  const claims=async client=>(await client.query("select current_setting('request.jwt.claims') claims")).rows[0].claims
  const db=new Client({...checkLocal().database,database:fixture});
  const founder=randomUUID(),session=randomUUID();
  const adminClaims=JSON.stringify({sub:founder,session_id:session,aal:"aal2",role:"authenticated"});
  await db.connect();
  try {
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'restore-founder@example.test',now())",[founder]);
    await db.query("insert into auth.sessions(id,user_id) values($1,$2)",[session,founder]);
    await db.query("select public.cafe_operator_manage_founder('restore-founder@example.test',true)");
    await db.query("set role authenticated");
    await db.query("select set_config('request.jwt.claims',$1,false)",[adminClaims]);
    await db.query("select public.cafe_admin_business_detail($1)",[cafe]);
  } finally { await db.end(); }
  return {
    adminClaims,cafe,employee,owner:await claims(owner),buyer:await claims(buyer),
    backup:run(['pg_dump','-Fc','-U','postgres','-d',fixture])
  }
}

async function replayDecisions(copy,snapshot){
  const {cafe,employee,owner,buyer}=snapshot
  const before=(await copy.query(`select
    exists(select from cafe_private.members where sms and whatsapp and birthday is not null and anniversary is not null) as preferences,
    exists(select from cafe_private.ratings where note='Restore rehearsal') as rating,
    exists(select from cafe_private.deliveries where status='queued') as queued,
    exists(select from cafe_private.deliveries where status='portal' and gift='Cookie') as voucher,
    exists(select from cafe_private.deliveries where status='delivered' and cost=250) as receipt`)).rows[0]
  assert.deepEqual(before,{preferences:true,rating:true,queued:true,voucher:true,receipt:true})
  const audit=await copy.query("select 1 from cafe_admin.audit_events where actor_id=$1 and action='business_profile_viewed' and organisation_id=$2",[JSON.parse(snapshot.adminClaims).sub,cafe]);
  assert.equal(audit.rowCount,1);
  await copy.query('set role authenticated')
  await copy.query("select set_config('request.jwt.claims',$1,false)",[snapshot.adminClaims]);
  assert.equal((await copy.query("select public.cafe_admin_access()->>'role' as role")).rows[0].role,"super_admin");
  console.log("PASS restored founder permissions and business access history.");
  await copy.query("select set_config('request.jwt.claims',$1,false)",[owner])
  await copy.query("select public.cafe_revoke_staff($1,$2)",[cafe,employee])
  await copy.query("select set_config('request.jwt.claims',$1,false)",[buyer])
  await copy.query("select public.cafe_privacy($1,'withdraw')",[cafe])
  await assert.rejects(copy.query('select public.cafe_club($1)',[cafe]),/verified customer/)
  await copy.query('reset role')
  const remaining=await copy.query("select 1 from cafe_private.members union all select 1 from cafe_private.permissions union all select 1 from cafe_private.ratings union all select 1 from cafe_private.deliveries union all select 1 from public.organisation_memberships where active and user_id=$1",[employee])
  assert.equal(remaining.rowCount,0)
  console.log('PASS restored marketing preferences, dates, rating, queued messages, voucher and receipt. Replayed withdrawal and staff revocation.')
}

// Both databases contain only the synthetic accounts and rows from our test harness.
export async function rehearseRestore(source,admin,config,fixture,snapshot) {
  assert.match(fixture,/^cafe_test_[0-9a-f]{32}$/)
  const restored=fixture+"_restored"
  const copy=new Client({...config,database:restored})
  await admin.query("create database "+restored+" template template0")
  const digest="select (select count(*) from public.loyalty_sales) as sales, (select count(*) from public.loyalty_reversals) as reversals, (select count(*) from public.cafe_audit_events) as events, (select count(*) from cafe_private.customer_portal_links) as links, (select count(*) from cafe_private.customer_contacts) as contacts, (select jsonb_agg(cafe_private.balance(organisation_id,customer_id) order by customer_id) from public.loyalty_accounts) as balances, (select md5(string_agg(to_jsonb(l)::text,',' order by l.id)) from public.loyalty_ledger l) as ledger"
  try {
    run(['pg_restore','-U','postgres','--exit-on-error','-d',restored],{input:snapshot.backup})
    await copy.connect()
    await replayDecisions(copy,snapshot)
    const original=(await source.query(digest)).rows[0]
    assert.ok(Number(original.sales)>=2)
    assert.deepEqual((await copy.query(digest)).rows[0],original)
    assert.equal(original.links,'0')
    assert.equal(original.contacts,'0')
    console.log('PASS isolated dump and restore. Ledger digest, balances, sales, reversals, audit counts and withdrawn access match.')
  } finally{
    await copy.end()
    await admin.query('drop database '+restored)
  }
}
