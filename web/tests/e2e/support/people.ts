import { createHmac, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { checkLocal } from "../../../scripts/private.mjs";
import { localAdmin } from "../../../scripts/local-admin.mjs";

const password = "LocalCafeDemo26!";

export async function rows(sql: string, values: unknown[] = []) {
  const db = new Client({ ...checkLocal().database, database: "postgres" });
  await db.connect();
  try {
    return (await db.query(sql, values)).rows;
  } finally {
    await db.end();
  }
}

/** A confirmed account that belongs to no restaurant. */
export async function account(kind: string) {
  const email = `${kind}-${randomUUID().slice(0, 12)}@example.test`;
  const { data, error } = await localAdmin().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  return { email, id: data.user.id };
}

/** An approved founder, and the way to take that approval back. The last founder cannot be removed, so on an empty database it stays. */
export async function founder() {
  const { email, id } = await account("founder");
  const allow = async (enabled: boolean) => (await localAdmin().rpc("cafe_operator_manage_founder", { account_email: email, enabled })).error;
  expect(await allow(true)).toBeNull();
  return {
    email,
    async remove() {
      const others = await rows("select 1 from cafe_admin.admin_accounts where active and user_id<>$1 limit 1", [id]);
      if (others.length) expect(await allow(false)).toBeNull();
    },
  };
}

/** Types an email and password at a sign-in address and waits until that page is left. */
export async function signIn(page: Page, address: string, email: string) {
  await page.goto(address);
  const submit = page.getByRole("button", { name: "Sign in", exact: true });
  await expect(submit).toBeEnabled();
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.locator("input[name=password]:visible").fill(password);
  await submit.click();
  await expect(submit).toHaveCount(0);
}

function oneTimeCode(key: string) {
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

/** Adds an authenticator to the account that has just signed in, and passes the second step with it. */
export async function secondStep(page: Page) {
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  await expect(page.getByAltText("Authenticator setup QR code")).toBeVisible();
  await page.getByText("Show manual setup key").click();
  const secret = (await page.locator("code").textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(oneTimeCode(secret));
  const verify = page.getByRole("button", { name: "Verify code" });
  await verify.click();
  await expect(verify).toHaveCount(0);
}
