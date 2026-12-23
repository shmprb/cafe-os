import { mkdtempSync, readFileSync, cpSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { Client } from "pg";
import assert from "node:assert/strict";
import ts from "typescript";
import { localAdmin } from "./local-admin.mjs";

async function freePort() {
  const server = createServer();
  await new Promise((done, fail) => server.on("error", fail).listen(0, "127.0.0.1", done));
  const port = server.address().port;
  await new Promise((done) => server.close(done));
  return port;
}
mkdirSync(".checks", { recursive: true });
const dir = mkdtempSync(resolve(".checks", "install-"));
const config = ts.parseConfigFileTextToJson("config.jsonc", readFileSync("supabase/config.jsonc", "utf8")).config;
config.project_id = "rehearsal-" + randomUUID().slice(0, 12);
const seed = resolve("scripts/tenant-demo.mjs");
for (const path of ["supabase/templates", "supabase/migrations", "supabase/tests", "scripts/private.yml"])
  cpSync(path, resolve(dir, path), { recursive: true });
for (const service of [config.api, config.db, config.local_smtp]) service.port = await freePort();
writeFileSync(resolve(dir, "supabase/config.jsonc"), JSON.stringify(config));
const home = process.cwd();
process.chdir(dir);
const { manageLocal, compose } = await import("./private.mjs?install");
try {
  const stack = await manageLocal("start");
  assert.equal(stack.project, config.project_id + "-private");
  const db = new Client({ ...stack.database, database: "postgres" });
  await db.connect();
  try {
    const counts = async () =>
      (
        await db.query(
          "select (select count(*) from auth.users)::int users,(select count(*) from public.organisations)::int cafes,(select count(*) from public.outlets)::int outlets,(select count(*) from public.customers)::int customers,(select count(*) from public.loyalty_sales)::int sales,(select count(*) from public.loyalty_rule_versions)::int rules,(select max((cafe_private.balance(organisation_id,customer_id)->>'available')::int) from public.loyalty_accounts) points",
        )
      ).rows[0];
    assert.equal((await counts()).users, 0);
    if (process.argv.includes("--partial")) {
      const admin = localAdmin(stack);
      for (const email of ["owner@cornercup", "owner@dailydrip", "staff@cornercup", "aarav@cornercup"]) {
        const { error } = await admin.auth.admin.createUser({
          email: email + ".example.com",
          password: "LocalCafeDemo26!",
          email_confirm: true,
        });
        if (error) throw error;
      }
      assert.equal((await counts()).users, 4);
      assert.equal((await counts()).cafes, 0);
    }
    for (let run = 0; run < 2; run++) {
      execFileSync(process.execPath, ["--env-file=.env.local", seed, "seed"], { stdio: "inherit" });
      assert.deepEqual(await counts(), {
        users: 4,
        cafes: 2,
        outlets: 3,
        customers: 3,
        sales: 1,
        rules: 2,
        points: 1200,
      });
    }
  } finally {
    await db.end();
  }
  await manageLocal("stop");
  await manageLocal("start");
  execFileSync(process.execPath, ["--env-file=.env.local", seed, "verify"], { stdio: "inherit" });
  if (process.argv.includes("--database"))
    execFileSync(process.execPath, [resolve(home, "scripts/database-check.mjs"), "--restore"], {
      stdio: "inherit",
    });
  console.log("PASS private startup, sample data, rerun and restart");
} finally {
  if (config.project_id.match(/^rehearsal-[a-f0-9-]{12}$/)) compose("down", "--volumes");
  process.chdir(home);
  rmSync(dir, { recursive: true, force: true });
}
