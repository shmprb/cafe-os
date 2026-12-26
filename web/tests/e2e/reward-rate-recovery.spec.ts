import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { localCode } from "./mail";
import { buyer } from "./buyer";
import { checkLocal } from "../../scripts/private.mjs";

async function fixtureRows(sql: string, values: string[]) {
  const db = new Client({ ...checkLocal().database, database: "postgres" });
  await db.connect();
  try {
    return (await db.query(sql, values)).rows;
  } finally {
    await db.end();
  }
}

async function staffLogin(page: Page, email: string) {
  await page.goto("/protected/checkout");
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.locator("input[name=password]:visible").fill("LocalCafeDemo26!");
  await page.getByRole("button", { name: "Login to your Motherboard account", exact: true }).click();
  await expect(page.getByLabel("Mobile number")).toBeVisible();
}

async function choosePremiumCoffee(page: Page) {
  await page.getByText("Redeem a free item", { exact: true }).click();
  await page.getByText("Premium coffee", { exact: false }).first().click();
}

test("changed rate cancels a waiting reward and lets the cashier request again at the new rate", async ({ page, browser, baseURL }) => {
  const person = await buyer(true);
  const customerEmail = person.account + "@cornercup.example.com";
  await staffLogin(page, person.staffEmail);
  await page.getByLabel("Mobile number").fill(person.phone);
  await page.getByRole("button", { name: "Find customer" }).click();
  await expect(page.getByText(person.name)).toBeVisible();
  await page.getByLabel(/Paid subtotal/).fill("300");
  await choosePremiumCoffee(page);
  await page.getByRole("button", { name: "Request customer approval" }).click();
  await expect(page.getByText("Awaiting approval", { exact: true })).toBeVisible();

  const customerContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const portal = await customerContext.newPage();
  await portal.goto("/auth/login?area=customer");
  await portal.getByRole("textbox", { name: "Email address" }).fill(customerEmail);
  await portal.getByRole("button", { name: "Email me a code" }).click();
  await portal.getByLabel("6-digit code").fill(await localCode(customerEmail, "sign-in code"));
  await portal.getByRole("button", { name: "Verify email code" }).click();
  await expect(portal).toHaveURL(/\/my/);
  await expect(portal.getByRole("button", { name: "Approve reward" })).toBeVisible();

  await fixtureRows("update public.organisations set points_per_hundred=20 where id=$1", [person.cafe]);

  await portal.getByRole("button", { name: "Approve reward" }).click();
  await expect(portal.getByText(/no longer valid because the café's rules changed/i)).toBeVisible();
  await expect(portal.getByRole("button", { name: "Approve reward" })).toHaveCount(0);

  await expect(page.getByRole("button", { name: "Continue earn-only" })).toBeVisible();
  await expect(page.getByRole("button", { name: /retry same request/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Continue earn-only" }).click();
  await choosePremiumCoffee(page);
  await page.getByRole("button", { name: "Request customer approval" }).click();
  await expect(page.getByText(/rules changed\. review the updated rate/i)).toBeVisible();
  await expect(page.getByText("20 points per ₹100 paid").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry same request" })).toHaveCount(0);
  await page.getByRole("button", { name: "Request customer approval" }).click();
  await expect(page.getByText("Awaiting approval", { exact: true })).toBeVisible();

  await expect(portal.getByRole("button", { name: "Approve reward" })).toBeVisible({ timeout: 10000 });
  await portal.getByRole("button", { name: "Approve reward" }).click();
  await expect(portal.getByText(/Approved\. Café staff/)).toBeVisible();
  await expect(page.getByText(/Customer approved Premium coffee/)).toBeVisible({ timeout: 10000 });

  const receipt = "RATE-" + randomUUID().slice(0, 8);
  await page.getByLabel("POS receipt number").fill(receipt);
  await page.getByRole("button", { name: "Save loyalty sale" }).click();
  await expect(page.getByText("Loyalty recorded", { exact: true })).toBeVisible();

  const sales = await fixtureRows("select earned_points, redeemed_points from public.loyalty_sales where receipt=$1", [receipt.toUpperCase()]);
  expect(sales).toEqual([{ earned_points: 60, redeemed_points: 1000 }]);
  const claims = await fixtureRows(
    "select status from cafe_private.reward_requests where organisation_id=$1 and customer_id=$2 order by created_at",
    [person.cafe, person.id],
  );
  expect(claims.map((row) => row.status)).toEqual(["cancelled", "completed"]);
  await customerContext.close();
});
