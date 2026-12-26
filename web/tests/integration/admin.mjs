import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Only the disposable database assembled by database-check.mjs. Roll back
// the upgrade rehearsal, including all synthetic records, before clean install.
export async function rehearseAdminUpgrade(db, migration) {
  assert.match(db.database, /^cafe_test_[0-9a-f]{32}$/);
  await db.query("begin");
  try {
    const id = randomUUID(),
      session = randomUUID();
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,'existing-founder@example.test',now())",
      [id],
    );
    await db.query("insert into auth.sessions(id,user_id) values($1,$2)", [session, id]);
    await db.query("select public.cafe_operator_manage_founder('existing-founder@example.test',true)");
    await db.query(
      "insert into public.organisations(name,active) select 'Sample business '||i, i%10<>0 from generate_series(1,10000) i",
    );
    await db.query(migration);
    await db.query("analyze public.organisations");
    assert.equal(
      (await db.query("select target_id from cafe_admin.audit_events where action='founder_migrated'")).rows[0]
        .target_id,
      id,
    );
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: id, session_id: session, aal: "aal2", role: "authenticated" }),
    ]);
    const snapshot = (await db.query("select public.cafe_admin_overview() as result")).rows[0].result;
    assert.equal(snapshot.businesses, 10000);
    assert.equal(snapshot.inactive_businesses, 1000);
    const start = performance.now();
    const directory = async (search = "", cursor = null) =>
      (
        await db.query("select public.cafe_admin_business_list($1,'all','all',$2,$3,25) as result", [
          search,
          cursor?.at ?? null,
          cursor?.id ?? null,
        ])
      ).rows[0].result;
    const first = await directory();
    const next = await directory("", first.next);
    assert.equal(new Set([...first.items, ...next.items].map((x) => x.id)).size, 50);
    const match = await directory("business 10000");
    assert.equal(match.items.length, 1);
    assert.equal(match.items[0].active, false);
    console.log(
      "PASS existing founder upgrade, 10,000 businesses, two non-overlapping pages with tied dates and one search in " +
        Math.round(performance.now() - start) +
        " ms",
    );
  } finally {
    await db.query("rollback");
  }
}
