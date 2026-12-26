import { expect, test, type Page } from "@playwright/test";
import { createHmac } from "node:crypto";
import { Client } from "pg";
import { checkLocal } from "../../scripts/private.mjs";
import { localCode } from "./mail";
import { buyer } from "./buyer";

const password = "LocalCafeDemo26!";

async function fixtureRows(sql: string, values: string[]) {
  const db = new Client({ ...checkLocal().database, database: "postgres" });
  await db.connect();
  try {
    return (await db.query(sql, values)).rows;
  } finally {
    await db.end();
  }
}

async function fixtureQuery(sql: string, values: string[]) {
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

async function staffLogin(page: Page, email: string) {
  await page.goto("/protected/orders");
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.locator("input[name=password]:visible").fill(password);
  await page.getByRole("button", { name: "Login to your Motherboard account", exact: true }).click();
  await expect(page).toHaveURL(/\/protected\/orders$/);
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
}

async function customerSignIn(page: Page, email: string) {
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill(await localCode(email, "sign-in code"));
  await page.getByRole("button", { name: "Verify email code" }).click();
}

test("customer table QR order reaches staff queue, earns points on payment", async ({ page, browser, baseURL }) => {
  const person = await buyer(true);
  const customerEmail = person.account + "@cornercup.example.com";
  const tables = await fixtureRows("select token, label from public.dining_tables where organisation_id=$1 and active limit 1", [person.cafe]);
  expect(tables).toHaveLength(1);
  const menu = await fixtureRows("select id, name, price_paise from public.menu_items where organisation_id=$1 and active order by name", [person.cafe]);
  expect(menu.map((item) => item.name)).toEqual(expect.arrayContaining(["Filter coffee", "Chocolate brownie"]));

  const customerContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const portal = await customerContext.newPage();
  await portal.goto(`/my/order?t=${tables[0].token}`);
  await expect(portal).toHaveURL(new RegExp(`/auth/login\\?area=customer&next=%2Fmy%2Forder%3Ft%3D${tables[0].token}`));
  await customerSignIn(portal, customerEmail);
  await expect(portal).toHaveURL(new RegExp(`/my/order\\?t=${tables[0].token}$`));
  await expect(portal.getByRole("heading", { name: "Order at your table" })).toBeVisible();
  await expect(portal.getByText(tables[0].label).first()).toBeVisible();
  await expect(portal.getByText("Filter coffee").first()).toBeVisible();

  await portal.getByRole("button", { name: "Add Filter coffee" }).click();
  await portal.getByRole("button", { name: "Add Filter coffee" }).click();
  await portal.getByRole("button", { name: "Add Chocolate brownie" }).click();
  await portal.getByLabel(/Note for the café/).fill("No sugar");
  await expect(portal.getByText("Total to pay at counter")).toBeVisible();
  await portal.getByRole("button", { name: /Place order/ }).click();
  const placedText = await portal.getByText(/Order ORD-\d+ sent/).innerText();
  const orderNumber = placedText.match(/ORD-\d+/)![0];
  await expect(portal.getByText(new RegExp(`Order ${orderNumber} sent`))).toBeVisible();
  await expect(portal.getByText("2 × Filter coffee")).toBeVisible();
  await expect(portal.getByText("Pay at counter", { exact: true })).toBeVisible();

  await staffLogin(page, person.staffEmail);
  const card = page.locator(".order-card").filter({ hasText: orderNumber });
  await expect(card).toBeVisible();
  await expect(card.getByText("Table QR")).toBeVisible();
  await expect(card.getByText("No sugar")).toBeVisible();
  await card.getByRole("button", { name: "Start preparing" }).click();
  await expect(card.getByText("Preparing", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Mark ready" }).click();
  await expect(card.getByText("Ready", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Mark served" }).click();
  await expect(card.getByText("Served", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Mark paid at counter" }).click();
  await expect(card.getByText("Paid", { exact: true })).toBeVisible();
  await expect(page.getByText(/marked paid\. 30 points added/)).toBeVisible();

  const orders = await fixtureRows("select status, payment_status, total_paise from public.orders where order_number=$1", [orderNumber]);
  expect(orders).toEqual([{ status: "served", payment_status: "paid", total_paise: "30000" }]);
  const sales = await fixtureRows("select earned_points, redeemed_points from public.loyalty_sales where receipt=$1", ["WEB-" + orderNumber]);
  expect(sales).toEqual([{ earned_points: 30, redeemed_points: 0 }]);
  const balance = await fixtureRows("select (cafe_private.balance($1,$2)->>'pending')::int as pending", [person.cafe, person.id]);
  expect(balance).toEqual([{ pending: 30 }]);

  await expect(portal.getByText("Paid", { exact: true })).toBeVisible({ timeout: 12000 });
  await expect(portal.getByText(/30 points added/)).toBeVisible({ timeout: 12000 });
  await customerContext.close();
});

test("staff places an order for a customer and can cancel it unpaid", async ({ page }) => {
  const person = await buyer(true);
  await staffLogin(page, person.staffEmail);
  await page.getByLabel("Customer mobile number").fill(person.phone);
  await page.getByRole("button", { name: "Find customer" }).click();
  await expect(page.getByText(person.name).first()).toBeVisible();
  await page.getByLabel("Table").selectOption({ label: "Table 1" });
  await page.getByRole("button", { name: "Add Chocolate brownie" }).click();
  await page.getByLabel(/Kitchen note/).fill("No nuts");
  await page.getByRole("button", { name: "Send order to counter" }).click();
  const status = await page.getByText(new RegExp(`Order ORD-\\d+ sent for ${person.name}`)).innerText();
  const orderNumber = status.match(/ORD-\d+/)![0];
  const card = page.locator(".order-card").filter({ hasText: orderNumber });
  await expect(card).toBeVisible();
  await expect(card.getByText("Staff order")).toBeVisible();
  await expect(card.getByText("Unpaid", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Cancel order" }).click();
  await card.getByLabel("Cancellation reason").fill("Customer left");
  await card.getByRole("button", { name: "Confirm cancel" }).click();
  await expect(card.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(card.getByText("Cancelled: Customer left")).toBeVisible();
  const orders = await fixtureRows("select status, payment_status, cancelled_reason from public.orders where order_number=$1", [orderNumber]);
  expect(orders).toEqual([{ status: "cancelled", payment_status: "unpaid", cancelled_reason: "Customer left" }]);
  const sales = await fixtureRows("select count(*)::int as n from public.loyalty_sales where organisation_id=$1 and customer_id=$2", [person.cafe, person.id]);
  expect(sales).toEqual([{ n: 1 }]);
});

test("owner adds a menu item and a table QR code", async ({ page }) => {
  const person = await buyer(true);
  await fixtureQuery("update public.organisation_memberships set role='owner' where organisation_id=$1 and user_id=$2", [person.cafe, person.staffId]);
  await page.goto("/protected/owner/menu");
  await page.getByRole("textbox", { name: "Email address" }).fill(person.staffEmail);
  await page.locator("input[name=password]:visible").fill(password);
  await page.getByRole("button", { name: "Login to your Motherboard account", exact: true }).click();
  await expect(page.getByRole("button", { name: "Set up authenticator" })).toBeVisible();
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  await expect(page.getByAltText("Authenticator setup QR code")).toBeVisible();
  await page.getByText("Show manual setup key").click();
  const secret = (await page.locator("code.auth-secret").textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(page).toHaveURL(/\/protected\/owner\/menu$/);
  await expect(page.getByRole("heading", { name: "Menu", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByLabel("Item name").fill("Cold brew");
  await page.getByLabel("Category").fill("Drinks");
  await page.getByLabel(/Menu price/).fill("120");
  await page.getByLabel("Description").fill("Slow-steeped chilled coffee");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("Menu item added.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cold brew" })).toBeVisible();

  await page.goto("/protected/owner/tables");
  await expect(page.getByRole("heading", { name: "Tables & QR" })).toBeVisible();
  await page.getByLabel("Table name").fill("Patio 1");
  await page.getByRole("button", { name: "Add table" }).click();
  await expect(page.getByText(/Table added\./)).toBeVisible();
  const card = page.locator(".order-table-card").filter({ hasText: "Patio 1" });
  await expect(card).toBeVisible();
  await expect(card.locator('[aria-label="QR code for Patio 1"] svg')).toBeVisible();
  const link = await card.getByLabel("Order link for Patio 1").inputValue();
  expect(link).toMatch(/\/my\/order\?t=[0-9a-f]{32}$/);
  await card.getByRole("button", { name: "Pause" }).click();
  await expect(card.getByText("Paused", { exact: true })).toBeVisible();
});
