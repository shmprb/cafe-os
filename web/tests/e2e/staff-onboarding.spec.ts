import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { localCode } from "./mail";
import { checkLocal } from "../../scripts/private.mjs";

async function fixtureQuery(sql: string, values: string[]) {
  const db = new Client({ ...checkLocal().database, database: "postgres" });
  await db.connect();
  try {
    expect((await db.query(sql, values)).rowCount).toBe(1);
  } finally {
    await db.end();
  }
}

test("a signed-out staff onboarding link keeps Café staff selected at sign-up", async ({ page }) => {
  const staffEmail = `staff-${randomUUID().slice(0, 8)}@example.test`;
  const invite = randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", "");
  await fixtureQuery(
    "insert into cafe_private.staff_invites(organisation_id,outlet_id,email,token_hash) values($1,$2,$3,sha256(convert_to($4,'UTF8')))",
    ["147ff4c0-f447-4ace-a593-8d08ffe57551", "69a94881-6e4f-4dd7-9034-54f8b0833b40", staffEmail, invite],
  );
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.name));

  await page.goto("/onboarding?kind=staff");
  await expect(page).toHaveURL(/\/auth\/login\?next=%2Fonboarding%3Fkind%3Dstaff$/);
  await expect(page.getByRole("heading", { name: "Welcome back!" })).toBeVisible();
  const createAccount = page.getByRole("link", { name: "Sign up", exact: true });
  await expect(createAccount).toHaveAttribute("href", "/auth/sign-up?kind=staff");
  await createAccount.click();
  await expect(page).toHaveURL(/\/auth\/sign-up\?kind=staff$/);
  await expect(page.getByRole("heading", { name: "Get Started - It's Free", exact: true })).toBeVisible();
  await expect(page.getByLabel("Invitation type")).toHaveCount(0);

  await page.getByLabel("Full Name").fill("Fictional Staff");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(staffEmail);
  await page.getByLabel("Mobile Number").fill("9000000101");
  await expect(page.getByLabel("Invitation code")).toHaveCount(0);
  await page.locator("input[name=password]:visible").fill("LocalCafeDemo26!");
  await page.getByRole("button", { name: "Sign up today for free", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Enter your invitation code" })).toBeVisible();
  await expect(page.getByLabel("Invitation type")).toHaveValue("staff");
  await expect(page.getByLabel("Invitation code")).toBeVisible();
  await expect(page.getByText(staffEmail, {exact:false})).toBeVisible();
  await page.getByRole("button", { name: "Edit account details" }).click();
  await expect(page.getByRole("heading", { name: "Get Started - It's Free", exact: true })).toBeVisible();
  await expect(page.getByLabel("Invitation type")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Email", exact: true })).toHaveValue(staffEmail);
  await expect(page.getByLabel("Full Name")).toHaveValue("Fictional Staff");
  await expect(page.getByLabel("Mobile Number")).toHaveValue("9000000101");
  await page.getByRole("button", { name: "Sign up today for free", exact: true }).click();
  await expect(page.getByLabel("Invitation type")).toHaveValue("staff");
  await page.getByLabel("Invitation code").fill(invite);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByLabel("6-digit code").fill(await localCode(staffEmail, "Confirm"));
  await page.getByRole("button", { name: "Verify email code" }).click();
  await expect(page).toHaveURL(/\/onboarding\?kind=staff$/);
  await expect(page.getByRole("heading", { name: "Join your café team" })).toBeVisible();
  await expect(page.getByLabel("Invitation code")).toBeHidden();
  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(page).toHaveURL(/\/protected\/checkout$/);
  await expect(page.getByLabel("Mobile number")).toBeVisible();
  expect(errors).toEqual([]);
});
