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
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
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
  expect(menu.map((item) => item.name)).toEqual(expect.arrayContaining(["Americano", "Chocolate brownie"]));

  const customerContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const portal = await customerContext.newPage();
  await portal.goto(`/my/order?t=${tables[0].token}`);
  await expect(portal).toHaveURL(new RegExp(`/auth/login\\?area=customer&next=%2Fmy%2Forder%3Ft%3D${tables[0].token}`));
  await customerSignIn(portal, customerEmail);
  await expect(portal).toHaveURL(new RegExp(`/my/order\\?t=${tables[0].token}$`));
  await expect(portal.getByRole("heading", { name: "Order at " + tables[0].label })).toBeVisible();
  await expect(portal.getByText(tables[0].label).first()).toBeVisible();
  await expect(portal.getByText("Americano").first()).toBeVisible();

  await portal.getByRole("button", { name: "Add Americano" }).click();
  await portal.getByRole("button", { name: "Add Americano" }).click();
  await portal.getByRole("button", { name: "Add Chocolate brownie" }).click();
  await portal.getByLabel(/Note for the kitchen/).fill("No sugar");
  await expect(portal.getByText("Total to pay at counter")).toBeVisible();
  await portal.getByRole("button", { name: /Place order/ }).click();
  const placedText = await portal.getByText(/Order ORD-\d+ sent/).innerText();
  const orderNumber = placedText.match(/ORD-\d+/)![0];
  await expect(portal.getByText(new RegExp(`Order ${orderNumber} sent`))).toBeVisible();
  await expect(portal.getByText("2 × Americano")).toBeVisible();
  await expect(portal.getByText("Pay at counter", { exact: true })).toBeVisible();

  await staffLogin(page, person.staffEmail);
  const card = page.locator("[data-order]").filter({ hasText: orderNumber });
  const inLane = (name: string) => page.getByRole("region", { name, exact: true }).locator("[data-order]").filter({ hasText: orderNumber });
  await expect(inLane("Received")).toBeVisible();
  await expect(card.getByText("Table QR")).toBeVisible();
  await expect(card.getByText("No sugar")).toBeVisible();
  await card.getByRole("button", { name: "Start preparing" }).click();
  await expect(inLane("Preparing")).toBeVisible();
  await card.getByRole("button", { name: "Mark as ready" }).click();
  await expect(inLane("Ready")).toBeVisible();
  await card.getByRole("button", { name: "Mark as served" }).click();
  await expect(inLane("Served, not paid")).toBeVisible();
  await card.getByRole("button", { name: "Mark as paid" }).click();
  await expect(inLane("Finished").getByText("Paid", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Notifications" }).getByText(/marked as paid\. 30 points added/)).toBeVisible();

  const orders = await fixtureRows("select status, payment_status, total_paise from public.orders where order_number=$1", [orderNumber]);
  expect(orders).toEqual([{ status: "served", payment_status: "paid", total_paise: "30000" }]);
  const sales = await fixtureRows("select earned_points, redeemed_points from public.loyalty_sales where receipt=$1", [orderNumber]);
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
  await page.getByRole("button", { name: "New order" }).click();
  await page.getByLabel("Customer mobile number").fill(person.phone);
  await page.getByRole("button", { name: "Find customer" }).click();
  await expect(page.getByText(person.name).first()).toBeVisible();
  await page.getByRole("combobox", { name: "Table" }).click();
  await page.getByRole("option", { name: "Table 1" }).click();
  await page.getByRole("button", { name: "Add Chocolate brownie" }).click();
  await page.getByLabel(/Kitchen note/).fill("No nuts");
  await page.getByRole("button", { name: "Send order" }).click();
  const status = await page.getByRole("region", { name: "Notifications" }).getByText(new RegExp(`Order ORD-\\d+ sent for ${person.name}`)).innerText();
  const orderNumber = status.match(/ORD-\d+/)![0];
  const card = page.locator("[data-order]").filter({ hasText: orderNumber });
  await expect(card).toBeVisible();
  await expect(card.getByText("Staff order")).toBeVisible();
  await expect(card.getByText("Unpaid", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Cancel order" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Cancellation reason").fill("Customer left");
  await dialog.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(card.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(card.getByText("Reason: Customer left")).toBeVisible();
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
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Set up authenticator" })).toBeVisible();
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  await expect(page.getByAltText("Authenticator setup QR code")).toBeVisible();
  await page.getByText("Show manual setup key").click();
  const secret = (await page.locator("code").textContent())!.trim();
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
  await expect(page.getByRole("region", { name: "Notifications" }).getByText("Menu item added.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Cold brew" })).toBeVisible();

  await page.goto("/protected/owner/tables");
  await expect(page.getByRole("heading", { name: "Tables & QR" })).toBeVisible();
  await page.getByRole("button", { name: "Add table" }).click();
  await page.getByLabel("Table name").fill("Patio 1");
  await page.getByRole("button", { name: "Save table" }).click();
  await expect(page.getByRole("region", { name: "Notifications" }).getByText(/Table added\./)).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: "Patio 1" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "QR card for Patio 1" }).click();
  const card = page.getByRole("dialog").filter({ hasText: "Patio 1" });
  await expect(card.locator('[aria-label="QR code for Patio 1"] svg')).toBeVisible();
  const link = await card.getByLabel("Order link for Patio 1").inputValue();
  expect(link).toMatch(/\/my\/order\?t=[0-9a-f]{32}$/);
  await card.getByRole("button", { name: "Close" }).click();
  await row.getByRole("switch", { name: "Patio 1 takes orders" }).click();
  await expect(row.getByText("Paused", { exact: true })).toBeVisible();
});

test("a lost reply never makes a second order, for a guest or for staff", async ({ page, browser, baseURL }) => {
  const person = await buyer(true);
  const [table] = await fixtureRows("select token from public.dining_tables where organisation_id=$1 and active limit 1", [person.cafe]);
  const saved = () => fixtureRows("select o.id from public.orders o where o.organisation_id=$1 and o.customer_id=$2", [person.cafe, person.id]);

  /** The server gets the request and saves it. The browser never hears back, the given number of times. */
  async function loseReplies(target: Page, operation: string, times: number) {
    const sent: string[] = [];
    await target.route("**/api/cafe", async (route) => {
      const body = route.request().postDataJSON() as { op: string; params: Record<string, unknown> };
      if (body.op !== operation) return route.continue();
      sent.push(JSON.stringify(body.params));
      if (sent.length > times) return route.continue();
      await route.fetch();
      return route.abort("connectionreset");
    });
    return sent;
  }

  const guest = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const portal = await guest.newPage();
  await portal.goto(`/my/order?t=${table.token}`);
  await customerSignIn(portal, person.account + "@cornercup.example.com");
  const guestSent = await loseReplies(portal, "cafe_order_place", 4);
  await portal.getByRole("button", { name: "Add Americano" }).click();
  await portal.getByRole("button", { name: /Place order/ }).click();
  // Three tries by itself, then the choice goes back to the guest, who can only send the same order again.
  await expect(portal.getByText(/That will not create a second order/)).toBeVisible({ timeout: 20000 });
  expect(guestSent).toHaveLength(3);
  await expect(portal.getByRole("button", { name: "Add Americano" })).toBeDisabled();
  await portal.getByRole("button", { name: /Place order/ }).click();
  await expect(portal.getByText(/Order ORD-\d+ sent/)).toBeVisible({ timeout: 20000 });
  expect(new Set(guestSent).size).toBe(1);
  expect(await saved()).toHaveLength(1);
  await guest.close();

  await staffLogin(page, person.staffEmail);
  const staffSent = await loseReplies(page, "cafe_staff_order_create", 2);
  await page.getByRole("button", { name: "New order" }).click();
  await page.getByLabel("Customer mobile number").fill(person.phone);
  await page.getByRole("button", { name: "Find customer" }).click();
  await expect(page.getByText(person.name).first()).toBeVisible();
  await page.getByRole("button", { name: "Add Americano" }).click();
  await page.getByRole("button", { name: "Send order" }).click();
  const news = page.getByRole("region", { name: "Notifications" }).getByText(/Order ORD-\d+ sent/);
  await expect(news).toBeVisible({ timeout: 20000 });
  // The new ticket has the keyboard, so the next key press works on it.
  const ticket = page.locator("[data-order]").filter({ hasText: (await news.innerText()).match(/ORD-\d+/)![0] });
  await expect(ticket.getByRole("button", { name: "Start preparing" })).toBeFocused({ timeout: 5000 });
  expect(staffSent).toHaveLength(3);
  expect(new Set(staffSent).size).toBe(1);
  expect(await saved()).toHaveLength(2);
});
