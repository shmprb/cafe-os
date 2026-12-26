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
  let bits = 0,
    buffer = 0;
  const bytes: number[] = [];
  for (const digit of key.toUpperCase().replace(/\s|=/g, "")) {
    buffer = (buffer << 5) | alphabet.indexOf(digit);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hash = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return String(
    (hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}

async function customerSignIn(page: Page, email: string) {
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page
    .getByLabel("6-digit code")
    .fill(await localCode(email, "sign-in code"));
  await page.getByRole("button", { name: "Verify email code" }).click();
}
test("marketing and mobile customer offers", async ({
  page,
  browser,
  baseURL,
}) => {
  const person = await buyer(true);
  await fixtureQuery(
    "update public.organisation_memberships set role='owner' where organisation_id=$1 and user_id=$2",
    [person.cafe, person.staffId],
  );
  await page.goto("/protected/owner/marketing");
  await page
    .getByRole("textbox", { name: "Email address" })
    .fill(person.staffEmail);
  await page.locator("input[name=password]:visible").fill(password);
  await page
    .getByRole("button", {
      name: "Login to your Motherboard account",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Set up authenticator" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  await expect(page.getByAltText("Authenticator setup QR code")).toBeVisible();
  await page.getByText("Show manual setup key").click();
  const secret = (await page.locator("code.auth-secret").textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(page).toHaveURL(/\/protected\/owner\/marketing$/);
  // MFA redirects to a new document. Wait for its scripts before the first interaction.
  await page.waitForLoadState("load");
  await page.getByRole("button", { name: "Loyalty card", exact: true }).click();
  await page.getByLabel("Brand colour").fill("#ffffff");
  const card = page.locator(".club-card");
  await expect(card).toHaveCSS("background-color", "rgb(255, 255, 255)");
  // Include the brightest decorative stroke over the lightest gradient stop.
  const contrast = await card.evaluate((el) => {
    const style = getComputedStyle(el);
    const ring = getComputedStyle(el, "::after");
    const stops = [
      ...style.backgroundImage.matchAll(/rgba[(]0, 0, 0, ([0-9.]+)[)]/g),
    ];
    const alpha = (colour: string) =>
      Number(colour.match(/, ([0-9.]+)[)]$/)?.[1] ?? 1);
    const stroke = Math.max(
      alpha(ring.borderTopColor),
      alpha(ring.outlineColor),
    );
    const value =
      1 - Math.min(...stops.map((s) => Number(s[1]))) * (1 - stroke);
    return 1.05 / (Math.pow((value + 0.055) / 1.055, 2.4) + 0.05);
  });
  await expect(card.locator("strong")).toHaveCSS("color", "rgb(255, 255, 255)");
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  await page.getByLabel("Program name").fill("Bean Society");
  await page
    .getByLabel("Google review link")
    .fill("https://g.page/r/demo/review");
  await page.getByRole("button", { name: "Save loyalty card" }).click();
  await expect(page.getByText("Loyalty card and links saved.")).toBeVisible();
  await page.getByRole("button", { name: "Referrals", exact: true }).click();
  await page.getByLabel("Reward for each person").fill("Mini muffin");
  await page.getByRole("button", { name: "Save referral reward" }).click();
  await expect(page.getByText("Referral settings saved.")).toBeVisible();
  await page.getByRole("button", { name: "Smart QR" }).click();
  await expect(page.locator(".club-qr")).toHaveCount(3);
  const url = await page.getByLabel("Share link").nth(1).inputValue();
  await page.getByRole("button", { name: "Campaigns", exact: true }).click();
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Campaign name").fill("Weekend club");
  await page
    .getByLabel("Message", { exact: true })
    .fill("Welcome to the weekend");
  await page.getByLabel("One-use reward").fill("Espresso");
  await page.getByRole("button", { name: "Schedule campaign" }).click();
  await expect(page.getByText("Campaign scheduled.")).toBeVisible();
  await fixtureRows("select cafe_private.run_campaigns($1)", [person.cafe]);
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
  });
  const customer = await context.newPage();
  await customer.goto(url);
  await customerSignIn(customer, person.account + "@cornercup.example.com");
  await expect(customer.getByText("Bean Society")).toBeVisible();
  await expect(customer.getByText("Weekend club")).toBeVisible();
  await customer.getByRole("button", { name: "4 stars" }).click();
  await customer.getByLabel("Private feedback").fill("Loved the espresso");
  await customer.getByRole("button", { name: "Send feedback" }).click();
  await expect(
    customer.getByText("Feedback saved.", { exact: false }),
  ).toBeVisible();
  await customer.getByLabel("WhatsApp offers").check();
  await customer.getByRole("button", { name: "Save preferences" }).click();
  await expect(customer.getByText("Your preferences are saved.")).toBeVisible();
  expect(
    await customer.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const code = await customer.locator(".club code").first().innerText();
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText("Updated.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Feedback", exact: true }).click();
  await expect(page.getByText("Loved the espresso")).toBeVisible();
  await page.getByRole("button", { name: "Referrals", exact: true }).click();
  await page.getByLabel("Voucher code").fill(code);
  await page.getByRole("button", { name: "Mark as used" }).click();
  await expect(page.getByText("Redeemed · Espresso")).toBeVisible();
  const [voucher] = await fixtureRows(
    "insert into cafe_private.deliveries(org,person,source,occasion,gift,status) select organisation_id,customer_id,id,'referral','Mini muffin','portal' from public.loyalty_sales where organisation_id=$1 and customer_id=$2 returning code,source",
    [person.cafe, person.id],
  );
  await page.getByLabel("Voucher code").fill(voucher.code);
  await page.getByRole("button", { name: "Mark as used" }).click();
  await expect(page.getByText("Redeemed · Mini muffin")).toBeVisible();
  const purchases = page
    .locator(".club-stat")
    .filter({ hasText: "Qualifying purchases" })
    .locator("b");
  await expect(purchases).toHaveText("1");
  const response = await page.request.post("/api/cafe", {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      op: "cafe_reverse_loyalty_sale",
      params: {
        c: person.cafe,
        sale: voucher.source,
        reason: "Till refund",
        req: crypto.randomUUID(),
      },
    },
  });
  expect(response.ok()).toBeTruthy();
  await page.reload();
  await page.getByRole("button", { name: "Review vouchers (1)" }).click();
  const warning = page.getByRole("alert").filter({ hasText: "manual review" });
  await expect(warning).toContainText(voucher.code);
  await expect(warning).toContainText("Mini muffin");
  await expect(warning).toContainText("Till refund");
  await expect(purchases).toHaveText("0");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await context.close();
});
