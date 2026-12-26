import {checkLocal} from "./private.mjs";
import {testTransactions} from '../tests/integration/transactions.mjs'
import {Client} from "pg"
import {readFileSync,readdirSync,existsSync} from "node:fs"
import {randomUUID} from "node:crypto"
const name="cafe_test_"+randomUUID().replaceAll("-","")
const local=checkLocal().database
const admin=new Client({...local,database:"postgres"})
const db=new Client({...local,database:name})
await admin.connect()
await admin.query("create database "+name+" template template0")
try {
 await db.connect()
 await db.query("create schema auth; create schema extensions; create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, banned_until timestamptz);create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz); grant usage on schema auth to authenticated,anon;")
 for(const {def} of (await admin.query("select pg_get_functiondef(oid) def from pg_proc where pronamespace='auth'::regnamespace and proname in ('uid','jwt')")).rows)await db.query(def)
 for(const file of readdirSync("supabase/migrations").filter(f=>f.endsWith(".sql")).sort()){
 console.log(file)
 const migration=readFileSync("supabase/migrations/"+file,"utf8")
 if(file==="20261226000100_admin_foundation.sql"){
  const {rehearseAdminUpgrade}=await import('../tests/integration/admin.mjs')
  await rehearseAdminUpgrade(db,migration)
 }
 await db.query(migration)
 }
 if(existsSync("supabase/tests")){
 await db.query("create extension if not exists pgtap with schema extensions;set search_path=public,extensions")
 for(const f of readdirSync("supabase/tests").filter(f=>f.endsWith(".sql"))){
 const tests=await db.query(readFileSync("supabase/tests/"+f,'utf8'))
 const report=[tests].flat().flatMap(r=>r.rows.flatMap(x=>Object.values(x))).join("\n")
 console.log(report)
 if(/not ok|Looks like/i.test(report)) throw Error("Failed "+f)
 }
 }
 const restore=process.argv.includes("--restore") ? await import('../tests/integration/restore.mjs') : null
 const snapshot=await testTransactions(db,{...local,database:name},restore?.captureSnapshot)
 if(restore) await restore.rehearseRestore(db,admin,local,name,snapshot)
} catch(e){console.error(e.message,e.position,e.where,e.detail);process.exitCode=1}
finally{await db.end();await admin.query("drop database "+name);await admin.end()}
