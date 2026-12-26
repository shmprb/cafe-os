import { localCode } from "./mail";
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { checkLocal } from "../../scripts/private.mjs";
import { buyer } from "./buyer";

async function bill(page: Page) {
  const person = await buyer(true);
  await page.goto("/protected/checkout");
  await page.getByLabel("Email address").fill(person.staffEmail);
  await page.locator("input[name=password]").fill("LocalCafeDemo26!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Mobile number").fill(person.phone);
  await page.getByRole("button", { name: "Find customer" }).click();
  await expect(page.getByText(person.name)).toBeVisible();
  await page.getByLabel(/Paid subtotal/).fill("300");
  const receipt = "T-" + randomUUID();
  await page.getByLabel("POS receipt number").fill(receipt);
  return { person, receipt, save: page.getByRole("button", { name: "Save loyalty sale" }) };
}
async function fixtureQuery(sql: string, values: string[]) {
  const db = new Client({ ...checkLocal().database, database: "postgres" });
  await db.connect();
  try {
    expect((await db.query(sql, values)).rowCount).toBe(1);
  } finally {
    await db.end();
  }
}
async function count(receipt: string) {
  const db = new Client({ ...checkLocal().database, database: "postgres" });
  await db.connect();
  try {
    return (await db.query("select id from public.loyalty_sales where receipt=$1", [receipt.toUpperCase()]))
      .rowCount;
  } finally {
    await db.end();
  }
}
test("revoked access stops retries, hides details and directs the cashier to an owner", async ({ page }) => {
  const { person, receipt, save } = await bill(page);
  await fixtureQuery(
    "update public.organisation_memberships set active=false where organisation_id=$1 and user_id=$2",
    [person.cafe, person.staffId],
  );
  await save.click();
  await expect(page.getByText(/owner/i).first()).toBeVisible();
  await expect(page.getByText(person.name)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /retry|save loyalty/i })).toHaveCount(0);
  expect(await count(receipt)).toBe(0);
});
test("a sign-in that ends keeps the unfinished receipt for the same person", async ({ page }) => {
  const { receipt, save } = await bill(page);
  let ended = false;
  await page.route("**/api/cafe", (route) => {
    if (ended) return route.fulfill({ status: 401, json: { error: "Your session ended. Sign in again.", code: "SESSION_ENDED" } });
    return /^cafe_(record_loyalty_sale|result)$/.test(route.request().postDataJSON().op) ? route.abort() : route.continue();
  });
  await save.click();
  const retry = page.getByRole("button", { name: "Retry same receipt" });
  await expect(page.getByRole("alert").filter({ hasText: /unknown/i })).toBeVisible();
  ended = true;
  await retry.click();
  await expect(page.getByText("Your access has changed")).toHaveCount(0);
  await expect(retry).toBeVisible();
  await page.unroute("**/api/cafe");
  await page.reload();
  await retry.click();
  await expect(page.getByText("Loyalty recorded", { exact: true })).toBeVisible();
  expect(await count(receipt)).toBe(1);
});
test("discarded successful response and offline status check recover one sale", async ({ page }) => {
  const { receipt, save } = await bill(page);
  let writes = 0;
  await page.route("**/api/cafe", async (route) => {
    const op = route.request().postDataJSON().op;
    if (op === "cafe_record_loyalty_sale") {
      writes++;
      const result = await route.fetch();
      expect(result.status()).toBe(200);
      return route.abort();
    }
    if (op === "cafe_result") return route.abort();
    return route.continue();
  });
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: /unknown|interrupted|uncertain/i })).toBeVisible();
  await page.unroute("**/api/cafe");
  await page.route("**/api/cafe", (route) => {
    if (route.request().postDataJSON().op === "cafe_record_loyalty_sale") writes++;
    return route.continue();
  });
  await page.reload();
  const retry = page
    .getByRole("button", { name: /retry|check (?:the |saved |same )?receipt|check status/i })
    .first();
  const saved = page.getByText("Loyalty recorded", { exact: true });
  await expect(saved.or(retry)).toBeVisible();
  if (await retry.isVisible()) await retry.click();
  await expect(saved).toBeVisible();
  expect(writes).toBe(1);
  expect(await count(receipt)).toBe(1);
});
test("a changed rule requires a new preview and confirmation after a reload", async ({ page }) => {
  const { person, receipt, save } = await bill(page);
  await fixtureQuery("update public.organisations set points_per_hundred=20 where id=$1", [person.cafe]);
  await save.click();
  await expect(page.getByText(/The rules changed/).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(new RegExp(receipt, "i")).first()).toBeVisible();
  await expect(page.getByText(/60\s*points/i).first()).toBeVisible();
  expect(await count(receipt)).toBe(0);
  await page.getByRole("button", { name: "Confirm and save this receipt" }).click();
  await expect(page.getByText("Loyalty recorded", { exact: true })).toBeVisible();
  expect(await count(receipt)).toBe(1);
  await fixtureQuery(
    "select 1 from public.loyalty_sales where receipt=$1 and earned_points=60 and customer_id=$2",
    [receipt.toUpperCase(), person.id],
  );
});

test("staff reset uses email without creating an authenticator", async ({ page }) => {
  const person = await buyer(true);
  await page.goto("/auth/forgot-password");
  await page.getByRole("textbox", { name: "Email address" }).fill(person.staffEmail);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill(await localCode(person.staffEmail, "Recover"));
  await page.getByRole("button", { name: "Verify email code" }).click();
  const password = "New-" + randomUUID();
  await page.locator("input[name=password]:visible").fill(password);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).toHaveURL(/\/protected\/checkout$/);
  await page.context().clearCookies();
  await page.goto("/auth/login");
  await page.getByRole("textbox", { name: "Email address" }).fill(person.staffEmail);
  await page.locator("input[name=password]:visible").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/protected\/checkout$/);
});

test("a pending request expires after refresh without holding points",async({page})=>{
  const {person}=await bill(page);
  await page.getByText("Premium coffee").first().click();
  await page.getByRole("button",{name:"Request customer approval"}).click();
  await expect(page.getByText("Awaiting approval",{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Pending approval/)).toBeVisible();
  await fixtureQuery("update cafe_private.reward_requests set expires_at=now()-interval '1 second' where customer_id=$1 and status='requested'",[person.id]);
  await expect(page.getByText(/reward request expired/i)).toBeVisible();
  await expect(page.getByRole("button",{name:"Find customer"})).toBeVisible();
  await fixtureQuery("select 1 from public.loyalty_accounts where customer_id=$1 and (cafe_private.balance(organisation_id,customer_id)->>'reserved')::int=0",[person.id]);
});

test("a staff link opens its own saved receipt and keeps another café private",async({page})=>{
  const {person,receipt,save}=await bill(page);
  await save.click();
  await expect(page.getByText("Loyalty recorded",{exact:true})).toBeVisible();
  const db=new Client({...checkLocal().database,database:"postgres"});
  await db.connect();
  const {rows:[record]}=await db.query("select id from public.loyalty_sales where receipt=$1",[receipt.toUpperCase()]).finally(()=>db.end());
  const link="/protected/transactions?sale="+record.id;
  for(const email of [person.staffEmail,"staff@cornercup.example.com"]){
    await page.context().clearCookies();
    await page.goto(link);
    await page.getByRole("textbox",{name:"Email address"}).fill(email);
    await page.locator("input[name=password]:visible").fill("LocalCafeDemo26!");
    await page.getByRole("button",{name:"Sign in",exact:true}).click();
    await expect(page).toHaveURL(new RegExp("sale="+record.id));
    const heading=page.getByRole("heading",{name:new RegExp(receipt,"i")});
    if(email===person.staffEmail)await expect(heading).toBeVisible();
    else{
      await expect(page.getByText(/No transactions found/i).first()).toBeVisible();
      await expect(heading).toHaveCount(0);
    }
  }
});
