import {checkLocal} from "../../scripts/private.mjs";
import {execFileSync} from "node:child_process"
import {Client} from 'pg'
import assert from 'node:assert/strict'

// Both databases contain only the synthetic accounts and rows from our test harness.
export async function rehearseRestore(source,admin,config,fixture) {
  assert.match(fixture,/^cafe_test_[0-9a-f]{32}$/)
  const restored=fixture+"_restored"
  const copy=new Client({...config,database:restored})
  await admin.query("create database "+restored+" template template0")
  const digest="select (select count(*) from public.loyalty_sales) as sales, (select count(*) from public.loyalty_reversals) as reversals, (select count(*) from public.cafe_audit_events) as events, (select count(*) from cafe_private.customer_portal_links) as links, (select count(*) from cafe_private.customer_contacts) as contacts, (select jsonb_agg(cafe_private.balance(organisation_id,customer_id) order by customer_id) from public.loyalty_accounts) as balances, (select md5(string_agg(to_jsonb(l)::text,',' order by l.id)) from public.loyalty_ledger l) as ledger"
  try {
    const run=(args,opts={})=>execFileSync('docker',['exec','-i',checkLocal().container,...args],{maxBuffer:10000000,...opts})
    const backup=run(['pg_dump','-Fc','-U','postgres','-d',fixture])
    run(['pg_restore','-U','postgres','--exit-on-error','-d',restored],{input:backup})
    await copy.connect()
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
