import { Client } from "pg";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { checkLocal } from "./private.mjs";
import { dispatch } from "./providers.mjs";

// Local rehearsal never contacts providers. Live execution requires a separate server, explicit
// command line flag and a protected configuration file keyed by organisation and campaign.
const live = process.argv.includes("--live");
if (
  live &&
  (!process.env.MARKETING_DATABASE_URL || !process.env.MARKETING_CONFIG)
)
  throw Error("Server configuration missing.");
const config = live
  ? JSON.parse(readFileSync(process.env.MARKETING_CONFIG, "utf8"))
  : {};
const database = live
  ? { connectionString: process.env.MARKETING_DATABASE_URL }
  : { ...checkLocal().database, database: "postgres" };
class ReportError extends Error {}

async function importReport(db, file) {
  if (!live) throw new ReportError("Reports require the provider database.");
  if (!file) throw new ReportError("Provide a JSON file after --report.");
  const input = readFileSync(file, "utf8");
  let rows;
  try {
    rows = JSON.parse(input);
  } catch {
    throw new ReportError("Invalid provider report JSON.");
  }
  if (!Array.isArray(rows))
    throw new ReportError("Expected a JSON array of receipts.");
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  await db.query("begin");
  try {
    for (const [index, r] of rows.entries()) {
      if (
        !r ||
        typeof r.org !== "string" ||
        !uuid.test(r.org) ||
        typeof r.campaign !== "string" ||
        !uuid.test(r.campaign) ||
        typeof r.providerId !== "string" ||
        !r.providerId.trim() ||
        !["delivered", "failed"].includes(r.status) ||
        !Number.isSafeInteger(r.paise) ||
        r.paise < 0 ||
        r.paise > 2147483647
      )
        throw new ReportError("Invalid provider report at row " + (index + 1));
      // Lock before comparing so concurrent reports see the first committed result.
      const result = await db.query(
        "select id,status,cost from cafe_private.deliveries where org=$1 and campaign=$2 and provider_id=$3 for update",
        [r.org, r.campaign, r.providerId],
      );
      const receipt = result.rows[0];
      if (
        result.rowCount !== 1 ||
        (receipt.status !== "accepted" &&
          (receipt.status !== r.status || receipt.cost !== r.paise))
      )
        throw new ReportError(
          "Unknown or conflicting receipt at row " + (index + 1),
        );
      if (receipt.status === "accepted")
        await db.query(
          "update cafe_private.deliveries set status=$1,cost=$2 where id=$3",
          [r.status, r.paise, receipt.id],
        );
    }
    await db.query("commit");
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}

async function run(db) {
  const report = process.argv.indexOf("--report");
  if (report !== -1) return importReport(db, process.argv[report + 1]);
  const { rows } = await db.query(
    "select distinct org from cafe_private.campaigns where active and starts<=now() and completed is null",
  );
  for (const { org } of rows)
    await db.query("select cafe_private.run_campaigns($1,$2)", [org, live]);
  if (!live) return;
  // Claim once. Indeterminate requests are held for reconciliation, never auto-retried.
  for (let i = 0; i < 100; i++) {
    const {
      rows: [job],
    } = await db.query(`with pending as (
 select d.id,d.org,d.campaign,q.channel,q.header,q.template,q.body,t.phone,
 (q.active and x.active and g.active and l.user_id is not null and
 case q.channel when 'sms' then m.sms else m.whatsapp end) as eligible
 from cafe_private.deliveries d join cafe_private.campaigns q on q.org=d.org and q.id=d.campaign
 join public.customers x on x.id=d.person join public.organisations g on g.id=d.org
 left join cafe_private.customer_contacts t on t.organisation_id=d.org and t.customer_id=d.person
 left join cafe_private.customer_portal_links l on l.organisation_id=d.org and l.customer_id=d.person
 left join cafe_private.members m on m.org=d.org and m.person=d.person
 where d.status='queued' order by d.issued limit 1 for update of d skip locked)
 update cafe_private.deliveries d set status=case when p.eligible then 'sending' else 'cancelled' end
 from pending p where d.id=p.id returning p.*`);
    if (!job) break;
    if (!job.eligible) continue;
    const org = config[job.org];
    const result = org?.approvedCampaigns?.includes(job.campaign)
      ? await dispatch(job, org)
      : { status: "preview" };
    await db.query(
      "update cafe_private.deliveries set status=$1,provider_id=$2 where id=$3 and status='sending'",
      [result.status, result.id || null, job.id],
    );
  }
}
do {
  const db = new Client(database);
  try {
    await db.connect();
    await run(db);
    console.log(
      new Date().toISOString(),
      live ? "Provider cycle finished" : "Local preview cycle finished",
    );
  } catch (error) {
    console.error(
      "Campaign cycle failed",
      error instanceof ReportError
        ? error.message
        : error.code || "Check configuration",
    );
    if (!process.argv.includes("--watch") || process.argv.includes("--report"))
      process.exitCode = 1;
  } finally {
    await db.end();
  }
  if (!process.argv.includes("--watch") || process.argv.includes("--report"))
    break;
  await wait(60000);
} while (true);
