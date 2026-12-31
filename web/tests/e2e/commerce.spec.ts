import { expect, test, type Page } from "@playwright/test";
import { createHmac, randomUUID } from "node:crypto";
import { Client } from "pg";
import { checkLocal } from "../../scripts/private.mjs";
import { localAdmin } from "../../scripts/local-admin.mjs";
import { buyer } from "./buyer";

const password = "LocalCafeDemo26!";

async function fixtureRows(sql: string, values: unknown[]) {
  const db = new Client({ ...checkLocal().database, database: "postgres" });
  await db.connect();
  try {
    return (await db.query(sql, values)).rows;
  } finally {
    await db.end();
  }
}

async function fixtureQuery(sql: string, values: unknown[]) {
  const rows = await fixtureRows(sql + " returning 1 as ok", values);
  expect(rows.length).toBe(1);
}

function totp(key: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, buffer = 0;
  const bytes: number[] = [];
  for (const digit of key.toUpperCase().replace(/\s|=/g, "")) {
    buffer = (buffer << 5) | alphabet.indexOf(digit);
    bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((buffer >> bits) & 255); }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hash = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

async function adminStatus(page: Page) {
  return page.evaluate(async () => {
    const response = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({op:"cafe_admin_access",params:{}}) });
    return {status:response.status, body: await response.json(), cache: response.headers.get("cache-control")};
  });
}

async function enrollAuthenticator(page: Page) {
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  await expect(page.getByAltText("Authenticator setup QR code")).toBeVisible();
  await page.getByText("Show manual setup key").click();
  const secret = (await page.locator("code").textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify code" }).click();
}

test("public landing is responsive, runs the real checkout demo without writes and submits a write-only enquiry", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.name));
  await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/regulars/i);
  await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toHaveAttribute("href", "/auth/login");
  await expect(page.getByText(/Owners can sign up with a verified email/i).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /Sample monthly prices/i })).toBeVisible();
  await expect(page.getByText("₹999").first()).toBeVisible();
  await expect(page.getByText("₹1,999").first()).toBeVisible();
  await expect(page.getByText(/nothing is charged/i).first()).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(mobileOverflow).toBe(false);
  await expect(page.getByRole("link", { name: "Create your account" }).first()).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });

  const question = page.getByRole("button", { name: "Do I need to replace my POS?" });
  await question.click();
  await expect(page.getByText(/No\. Keep the restaurant.s existing POS/i)).toBeVisible();

  const writes: string[] = [];
  const recordWrites = (request: { method: () => string; url: () => string }) => {
    if (request.method() === "POST") writes.push(request.url());
  };
  page.on("request", recordWrites);
  const demo = page.getByRole("region", { name: "Interactive checkout demo" });
  await expect(demo).toBeVisible();
  const available = demo.locator('[data-balance="available"]');
  const pending = demo.locator('[data-balance="pending"]');
  const held = demo.locator('[data-balance="held"]');
  await expect(available).toHaveText("1,200");
  await expect(pending).toHaveText("0");
  await expect(held).toHaveText("0");

  await demo.getByRole("button", { name: "Request Premium coffee" }).click();
  await expect(demo.locator('p[role="status"]')).toContainText(/waiting for customer approval/i);
  await demo.getByRole("button", { name: "Approve as customer" }).click();
  await expect(demo.locator('p[role="status"]')).toContainText(/approved/i);
  await expect(available).toHaveText("200");
  await expect(held).toHaveText("1,000");
  await demo.getByRole("button", { name: /Save POS receipt/ }).click();
  await expect(demo.locator('p[role="status"]')).toContainText(/30 points are pending/i);
  await expect(available).toHaveText("200");
  await expect(pending).toHaveText("30");
  await expect(held).toHaveText("0");
  await demo.getByRole("button", { name: "Start again" }).click();
  await expect(available).toHaveText("1,200");
  await expect(pending).toHaveText("0");
  page.off("request", recordWrites);
  expect(writes).toEqual([]);

  const email = `commerce-${randomUUID().slice(0, 8)}@example.test`;
  const form = page.getByRole("form", { name: "Contact the founder" });
  await expect(form.getByRole("combobox", { name: "Topic" })).toHaveText("Demo");
  await form.getByLabel("Your name").fill("Fictional Café Owner");
  await form.getByLabel("Email address").fill(email);
  await form.getByLabel("Restaurant name").fill("Fictional Landing Café");
  await form.getByLabel("Phone").fill("+919000000010");
  await form.getByLabel("Message").fill("Please arrange a demo for a fictional café rehearsal.");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/Message saved\./i)).toBeVisible();
  const stored = await fixtureRows("select topic, name, status from cafe_commerce.enquiries where email=$1", [email]);
  expect(stored).toEqual([{ topic: "demo", name: "Fictional Café Owner", status: "new" }]);

  const bad = await page.evaluate(async () => {
    const response = await fetch("/api/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Fictional Owner", email: "not-an-email", topic: "support", message: "tiny" }),
    });
    return { status: response.status, body: await response.json() };
  });
  expect(bad.status).toBe(400);
  expect(bad.body.ok).toBeUndefined();
  expect((await page.request.get("/api/enquiry")).status()).toBe(405);
  expect(errors).toEqual([]);
});

test("owner saves business details and completes a retry-safe simulated plan that can be cancelled and reactivated", async ({ page }) => {
  const person = await buyer(true);
  await fixtureQuery("update public.organisation_memberships set role='owner' where organisation_id=$1 and user_id=$2", [
    person.cafe,
    person.staffId,
  ]);

  await page.goto("/protected/owner/subscription");
  await page.getByRole("textbox", { name: "Email address" }).fill(person.staffEmail);
  await page.locator("input[name=password]:visible").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await enrollAuthenticator(page);
  await expect(page).toHaveURL(/\/protected\/owner\/subscription$/);
  // MFA redirects to a new document. Wait for its scripts before the first interaction.
  await page.waitForLoadState("load");
  await expect(page.getByRole("heading", { name: "Subscription", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Subscription" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("combobox", { name: "Organisation" })).toBeVisible();
  await expect(page.getByText(/Local simulation is off/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete simulated purchase" })).toBeDisabled();

  const legalName = `Fictional Commerce Café ${person.account}`;
  await page.getByLabel("Legal business name").fill(legalName);
  await page.getByLabel("Contact email").fill(person.staffEmail);
  await page.getByLabel("Contact phone").fill("+919000000020");
  await page.getByLabel("GSTIN").fill(" 00aaaaa0000a1z0 ");
  await page.getByLabel("Address").fill("12 Fiction Lane, Test Nagar");
  await page.getByRole("button", { name: "Save business details" }).click();
  await expect(page.getByRole("region", { name: "Notifications" }).getByText(/Business details saved/i)).toBeVisible();
  await expect(page.getByRole("region", { name: "Notifications" }).getByText(/format was checked only/i)).toBeVisible();
  await expect(page.getByLabel("GSTIN")).toHaveValue("00AAAAA0000A1Z0");
  const profiles = await fixtureRows(
    "select legal_name, gstin from cafe_commerce.business_profiles where organisation_id=$1",
    [person.cafe],
  );
  expect(profiles).toEqual([{ legal_name: legalName, gstin: "00AAAAA0000A1Z0" }]);

  await fixtureQuery(
    "insert into cafe_commerce.simulation_opt_ins(organisation_id, enabled, updated_by) values($1,true,$2) on conflict (organisation_id) do update set enabled=true, updated_by=excluded.updated_by",
    [person.cafe, person.staffId],
  );
  await page.reload();
  await expect(page.getByText(/Local simulation is enabled/i)).toBeVisible();
  await expect(page.getByRole("radio", { name: /Single outlet/ })).toBeChecked();
  const purchase = page.getByRole("button", { name: "Complete simulated purchase" });
  await expect(purchase).toBeEnabled();
  await purchase.evaluate((element: HTMLButtonElement) => {
    element.click();
    element.click();
  });
  await expect(page.getByRole("region", { name: "Notifications" }).getByText(/Simulated purchase saved/i)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Current simulated plan" })).toBeVisible();
  await expect(page.getByText("Single outlet").first()).toBeVisible();
  await expect(page.getByText("₹999").first()).toBeVisible();
  const purchases = await fixtureRows(
    "select id, plan_code, amount_paise, status, is_simulation, request_id from cafe_commerce.purchases where organisation_id=$1",
    [person.cafe],
  );
  expect(purchases).toHaveLength(1);
  expect(purchases[0]).toMatchObject({
    plan_code: "single-outlet",
    amount_paise: "99900",
    status: "simulated",
    is_simulation: true,
  });
  const requestId = purchases[0].request_id as string;

  const replay = await page.evaluate(async ({ cafe, request_id }) => {
    const response = await fetch("/api/cafe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        op: "cafe_subscription_purchase",
        params: { c: cafe, plan_code: "single-outlet", request_id },
      }),
    });
    return { status: response.status, body: await response.json() };
  }, { cafe: person.cafe, request_id: requestId });
  expect(replay.status).toBe(200);
  expect(replay.body.data.replayed).toBe(true);
  const afterReplay = await fixtureRows("select count(*)::int as n from cafe_commerce.purchases where organisation_id=$1", [person.cafe]);
  expect(afterReplay).toEqual([{ n: 1 }]);
  await expect(page.getByRole("heading", { name: "Purchase history" })).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);

  await page.getByRole("button", { name: "Cancel plan" }).click();
  await expect(page.getByRole("region", { name: "Notifications" }).getByText(/Simulated plan cancelled/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Reactivate plan" })).toBeVisible();
  const cancelled = await fixtureRows("select status from cafe_commerce.subscriptions where organisation_id=$1", [person.cafe]);
  expect(cancelled).toEqual([{ status: "cancelled" }]);

  await page.goto("/protected/owner");
  await expect(page.getByRole("link", { name: "Overview", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Latest sales" })).toBeVisible();
  await page.goto("/protected/owner/subscription");
  await expect(page.getByRole("button", { name: "Reactivate plan" })).toBeVisible();
  await page.getByRole("button", { name: "Reactivate plan" }).click();
  await expect(page.getByRole("region", { name: "Notifications" }).getByText(/Simulated plan reactivated/i)).toBeVisible();
  const active = await fixtureRows("select status from cafe_commerce.subscriptions where organisation_id=$1", [person.cafe]);
  expect(active).toEqual([{ status: "active" }]);
  expect((await page.goto("/admin/businesses/"+person.cafe))?.status()).toBe(404);

  expect((await page.request.post("/api/admin")).status()).toBe(404);
  await expect(page.getByText(legalName)).toHaveCount(0);
});

test("founder CRM requires allowlisted MFA, updates enquiries and records manual business review", async ({ page }) => {
  const founder = process.env.CAFE_FOUNDER_URL ?? "http://founder.localhost:3341";
  const target = new URL(founder);
  expect(target.hostname).toBe("founder.localhost");
  const localApi = "http://127.0.0.1:" + target.port + "/api/admin";
  const stack = checkLocal();
  const founderEmail = `founder-${randomUUID().slice(0, 8)}@example.test`;
  const created = await localAdmin(stack).auth.admin.createUser({
    email: founderEmail,
    password,
    email_confirm: true,
  });
  if (created.error) throw created.error;
  const admin = localAdmin(stack);
  const operator = await admin.rpc("cafe_operator_manage_founder", { account_email: founderEmail, enabled: true });
  expect(operator.error).toBeNull();
  expect(operator.data).toBe(created.data.user.id);

  const org = randomUUID();
  const ownerActor = randomUUID();
  const orgName = `Fictional Founder Review Café ${org.slice(0, 6)}`;
  await fixtureQuery(
    "insert into public.organisations(id,name) values($1,$2)",
    [org, orgName],
  );
  await fixtureQuery(
    "insert into cafe_commerce.business_profiles(organisation_id,legal_name,contact_email,contact_phone,gstin,address,updated_by) values($1,$2,$3,$4,$5,$6,$7)",
    [org, orgName, "fictional-business@example.test", "+919000000030", "00AAAAA0000A1Z0", "14 Fiction Road", ownerActor],
  );
  await fixtureQuery(
    "insert into cafe_commerce.simulation_opt_ins(organisation_id,enabled,updated_by) values($1,true,$2)",
    [org, ownerActor],
  );
  const starter = new Date();
  const end = new Date(starter.getTime() + 31 * 24 * 60 * 60 * 1000);
  await fixtureQuery(
    "insert into cafe_commerce.subscriptions(organisation_id,plan_code,amount_paise,status,started_at,current_period_end,updated_at) values($1,'single-outlet',99900,'active',$2,$3,now())",
    [org, starter.toISOString(), end.toISOString()],
  );
  await fixtureQuery(
    "insert into cafe_commerce.purchases(organisation_id,plan_code,plan_name,amount_paise,currency,status,period_start,period_end,request_id,actor_id) values($1,'single-outlet','Single outlet',99900,'INR','simulated',$2,$3,$4,$5)",
    [org, starter.toISOString(), end.toISOString(), randomUUID(), ownerActor],
  );

  const enquiryEmail = `founder-inbox-${randomUUID().slice(0, 8)}@example.test`;
  await page.goto("/");
  const submitted = await page.evaluate(async (email) => {
    const response = await fetch("/api/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Fictional Support Request",
        email,
        topic: "support",
        cafe_name: "Fictional Support Café",
        message: "Please help with a fictional local support question.",
      }),
    });
    return { status: response.status, body: await response.json() };
  }, enquiryEmail);
  expect(submitted.status).toBe(200);
  expect(submitted.body).toEqual({ ok: true });
  const enquiryRows = await fixtureRows("select id, reference from cafe_commerce.enquiries where email=$1", [enquiryEmail]);
  expect(enquiryRows).toHaveLength(1);
  const reference = enquiryRows[0].reference as string;

  const team = await page.context().newPage();
  await team.goto("/auth/login?next=/protected/checkout");
  await team.getByLabel("Email address").fill("staff@cornercup.example.com");
  await team.locator("input[name=password]").fill(password);
  await team.getByRole("button", {name:"Sign in",exact:true}).click();
  await expect(team.getByRole("textbox", {name:"Mobile number"})).toBeVisible();
  await page.goto(founder+"/admin/businesses/"+org);
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fadmin%2Fbusinesses%2F/);
  expect(await adminStatus(page)).toMatchObject({status:401,cache:"private, no-store"});
  await expect(page.getByRole("heading", {name:"Founder sign in"})).toBeVisible();
  await expect(page.getByRole("link", {name:/customer|sign up/i})).toHaveCount(0);
  const url=new URL(page.url());
  const badOrigin=await page.request.post(localApi,{headers:{Host:target.host,Origin:"https://example.test"},data:{op:"cafe_admin_access",params:{}}});
  expect(badOrigin.status()).toBe(403);
  const large=await page.request.post(localApi,{headers:{Host:target.host,Origin:url.origin},data:{op:"cafe_admin_access",params:{q:"a".repeat(8300)}}});
  expect(large.status()).toBe(413);
  await page.goto(founder+"/founder");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Ffounder$/);
  await page.getByRole("textbox", { name: "Email address" }).fill(founderEmail);
  await page.locator("input[name=password]:visible").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Set up authenticator" })).toBeVisible();
  expect(await adminStatus(page)).toMatchObject({status:403,body:{code:"MFA_REQUIRED"}});
  await page.goto(founder+"/admin/businesses/"+org);
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fadmin%2Fbusinesses%2F/);
  await enrollAuthenticator(page);
  await expect(page.getByRole("heading",{name:orgName,level:1})).toBeVisible();
  await page.getByRole("navigation",{name:"Founder console"}).getByRole("link",{name:"Inbox"}).click();
  await expect(page).toHaveURL(/\/founder$/);
  await expect(page.getByRole("heading", { name: "Inbox", level: 1 })).toBeVisible();
  await expect(page.getByText(/No staff, customer, loyalty or order data/i)).toBeVisible();

  const saved = page.getByRole("region", { name: "Notifications" });
  await page.getByRole("searchbox", { name: "Search enquiries and businesses" }).fill(enquiryEmail);
  const enquiryCard = page.getByRole("article").filter({ hasText: enquiryEmail });
  await expect(enquiryCard).toBeVisible();
  await expect(enquiryCard).toContainText(reference);
  await enquiryCard.getByRole("radiogroup", { name: "Status" }).getByRole("radio", { name: "In review" }).check();
  await enquiryCard.getByLabel("Note").fill("Replied during local rehearsal.");
  await enquiryCard.getByRole("button", { name: "Update enquiry" }).click();
  await expect(saved.getByText("Enquiry updated.")).toBeVisible();
  const updatedEnquiry = await fixtureRows("select status, status_note from cafe_commerce.enquiries where id=$1", [enquiryRows[0].id]);
  expect(updatedEnquiry).toEqual([{ status: "in_review", status_note: "Replied during local rehearsal." }]);

  await page.getByRole("searchbox", { name: "Search enquiries and businesses" }).fill(orgName);
  await page.getByRole("link", { name: /^Business reviews/ }).click();
  const businessCard = page.getByRole("article").filter({ hasText: orgName });
  await expect(businessCard).toBeVisible();
  await expect(businessCard).toContainText("00AAAAA0000A1Z0");
  await expect(businessCard).toContainText(/Format checked only/i);
  await expect(businessCard).toContainText("₹999");
  await businessCard.getByRole("radiogroup", { name: "Status" }).getByRole("radio", { name: "Manually reviewed" }).check();
  await businessCard.getByLabel("Review note").fill("Manual commercial review completed in local rehearsal.");
  await businessCard.getByRole("button", { name: "Save review" }).click();
  await expect(saved.getByText("Business review saved.")).toBeVisible();
  const reviews = await fixtureRows("select status, notes from cafe_commerce.business_reviews where organisation_id=$1", [org]);
  expect(reviews).toEqual([{
    status: "reviewed",
    notes: "Manual commercial review completed in local rehearsal.",
  }]);

  await businessCard.getByRole("button", { name: "Disable local simulation" }).click();
  await expect(saved.getByText("Local simulation updated.")).toBeVisible();
  const optIn = await fixtureRows("select enabled from cafe_commerce.simulation_opt_ins where organisation_id=$1", [org]);
  expect(optIn).toEqual([{ enabled: false }]);
  const audit = await fixtureRows(
    "select action from cafe_commerce.audit_events where organisation_id=$1 order by occurred_at desc",
    [org],
  );
  expect(audit.map((row) => row.action)).toEqual(expect.arrayContaining(["business_reviewed", "simulation_opt_in_changed"]));

  await page.getByRole("navigation", { name: "Founder console" }).getByRole("link", { name: "Overview" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
  const billing = page.locator("section").filter({has:page.getByRole("heading",{name:"Billing",exact:true})});
  await expect(billing.getByText("Not connected", { exact: true })).toBeVisible();
  await expect(page.getByText("Simulated billing only")).toBeVisible();
  await page.getByRole("radio",{name:"7 days",exact:true}).click();
  await expect(page).toHaveURL(/\?days=7$/);
  await expect(page.getByRole("radio",{name:"7 days",exact:true})).toBeChecked();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.getByRole("banner").getByRole("button").click();
  await page.getByRole("dialog").getByRole("link", { name: "Businesses" }).click();
  await page.getByLabel("Search businesses").fill("Missing-"+org);
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await expect(page.getByRole("heading", { name: "No matching businesses" })).toBeVisible();
  await page.getByLabel("Search businesses").fill(orgName);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("list", { name: "Businesses" }).getByRole("listitem").filter({ hasText: orgName })).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.setViewportSize({width:768,height:900});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.setViewportSize({width:1280,height:900});
  await expect(page.getByRole("row").filter({ hasText: orgName })).toHaveCount(1);
  await page.getByRole("link", { name: orgName, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/businesses/${org}$`));
  await expect(page.getByRole("heading", { name: orgName, level: 1 })).toBeVisible();
  await expect(page.getByText("fictional-business@example.test", { exact: true })).toBeVisible();
  await expect(page.getByText(/Format checked only/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  const readAudit = await fixtureRows("select action from cafe_admin.audit_events where organisation_id=$1", [org]);
  expect(readAudit).toEqual(expect.arrayContaining([{action:"business_profile_viewed"}]));
  expect((await adminStatus(page)).status).toBe(200);
  await team.reload();
  await expect(team.getByRole("textbox", {name:"Mobile number"})).toBeVisible();
  expect((await team.request.post("/api/admin")).status()).toBe(404);
  await team.getByRole("button",{name:"Sign out",exact:true}).first().click();
  await expect(team).toHaveURL(/\/auth\/login/);
  expect((await adminStatus(page)).status).toBe(200);
  // A fresh browser fixture may have no pre-existing founder. Keep a
  // separate confirmed account so the last-founder safeguard stays enabled.
  if (!(await fixtureRows("select 1 from cafe_admin.admin_accounts where active and user_id<>$1",[created.data.user.id])).length) {
    const replacement="continuity-"+randomUUID()+"@example.test";
    const user=await admin.auth.admin.createUser({email:replacement,password:randomUUID(),email_confirm:true});
    expect(user.error).toBeNull();
    expect((await admin.rpc("cafe_operator_manage_founder",{account_email:replacement,enabled:true})).error).toBeNull();
  }
  const revoke = await admin.rpc("cafe_operator_manage_founder", { account_email: founderEmail, enabled: false });
  expect(revoke.error).toBeNull();
  expect((await adminStatus(page)).status).toBe(403);
  await page.goto(founder+"/admin");
  await expect(page.getByRole("heading", { name: "Founder access required" })).toBeVisible();
  await page.getByRole("button",{name:"Sign out"}).click();
  await expect(page.getByRole("heading",{name:"Founder sign in"})).toBeVisible();
});
