import { expect, test } from "@playwright/test";
import { buyer } from "./buyer";
import { localCode } from "./mail";

test("customer and team sign-ins use separate sites", async ({ page, baseURL }) => {
  const customer = process.env.CAFE_CUSTOMER_ORIGIN ?? "http://customer.localhost:3351";
  await page.goto("/auth/login");
  await page.getByRole("link", { name: "Customer sign in" }).click();
  await expect(page).toHaveURL(customer + "/auth/login");
  await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
  await expect(page.locator("input[name=password]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Team sign in" })).toHaveAttribute("href", baseURL + "/auth/login");
  for (const path of ["/protected/checkout", "/auth/sign-up", "/admin", "/api/admin"]) {
    expect((await page.request.get(customer + path)).status()).toBe(404);
  }
  const token = "a".repeat(32);
  await page.goto("/my/order?t=" + token);
  await expect(page).toHaveURL(customer + "/auth/login?next=%2Fmy%2Forder%3Ft%3D" + token);
});

test("team login presents its heading, actions, footer links and OTP toggle", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.name));

  await page.goto("/auth/login?next=%2Fonboarding%3Fkind%3Dstaff");
  await expect(page.getByRole("tablist")).toHaveCount(0);

  const heading = page.getByRole("main");
  await expect(heading.getByRole("heading", { level: 1, name: "Sign in", exact: true })).toBeVisible();
  await expect(heading).toContainText("For restaurant owners and staff.");
  await expect(page.getByRole("link", { name: "Maître home" }).locator("svg")).toHaveAttribute("aria-hidden", "true");

  const email = page.getByLabel("Email address");
  const password = page.locator('input[name=password]');
  await expect(email).toHaveAttribute("placeholder", "name@example.com");
  await expect(password).toHaveAccessibleName("Password");
  await expect(password).toHaveAttribute("type", "password");

  await page.getByRole("checkbox", { name: "Show password" }).check();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("checkbox", { name: "Show password" }).uncheck();
  await expect(password).toHaveAttribute("type", "password");

  const otpButton = page.getByRole("button", { name: "Email me a code instead" });
  await expect(otpButton).toHaveAttribute("type", "button");
  await expect(page.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/auth/forgot-password");

  const primary = page.getByRole("button", { name: "Sign in", exact: true });
  await expect(primary).toBeVisible();
  await expect(primary.locator("svg")).toHaveCount(0);

  const footer = page.getByRole("paragraph").filter({ hasText: "New to Maître?" });
  await expect(footer).toContainText("New to Maître? Create your account");
  await expect(footer.getByRole("link", { name: "Create your account", exact: true })).toHaveAttribute("href", "/auth/sign-up?kind=staff");
  const customerLink = page.getByRole("link", { name: "Customer sign in" });
  await expect(customerLink).toHaveAttribute("href", (process.env.CAFE_CUSTOMER_ORIGIN ?? "http://customer.localhost:3351") + "/auth/login");
  expect(
    await page.evaluate(() => {
      const footerText = [...document.querySelectorAll("p")].find((element) =>
        element.textContent?.includes("New to Maître?"),
      );
      const customer = [...document.querySelectorAll("a")].find((element) => element.textContent === "Customer sign in");
      return Boolean(
        footerText &&
          customer &&
          (footerText.compareDocumentPosition(customer) & Node.DOCUMENT_POSITION_FOLLOWING),
      );
    }),
  ).toBe(true);

  await email.fill("owner@example.test");
  await otpButton.click();
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.locator("input[name=password]")).toHaveCount(0);
  await expect(email).toHaveValue("owner@example.test");
  await expect(page.getByRole("button", { name: "Email me a code instead" })).toHaveCount(0);
  await page.getByRole("button", { name: "Use my password instead" }).click();
  await expect(page.locator("input[name=password]")).toHaveAccessibleName("Password");
  await expect(page.getByLabel("Email address")).toHaveValue("owner@example.test");
  expect(errors).toEqual([]);
});

test("team login OTP verifies an existing account and keeps its destination", async ({ page }) => {
  const person = await buyer(true);
  await page.goto("/protected/checkout");
  await expect(page).toHaveURL(/\/auth\/login\?next=%2Fprotected%2Fcheckout$/);
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();

  await page.locator('input[name=email]').fill(person.staffEmail);
  await page.getByRole("button", { name: "Email me a code instead" }).click();
  await expect(page.locator("input[name=password]")).toHaveCount(0);
  await page.getByRole("button", { name: "Email me a code", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText(person.staffEmail, { exact: false })).toBeVisible();
  await page.getByLabel("6-digit code").fill(await localCode(person.staffEmail, "sign-in code"));
  await page.getByRole("button", { name: "Verify email code" }).click();
  await expect(page).toHaveURL(/\/protected\/checkout$/);
  await expect(page.getByLabel("Mobile number")).toBeVisible();
});

test("signup form validates name and Indian mobile digits and sends the owner email code directly", async ({ page }) => {
  await page.goto("/auth/sign-up");
  const intro = page.getByRole("main");
  await expect(intro.getByRole("heading", { level: 1, name: "Create your account", exact: true })).toBeVisible();
  await expect(intro.locator("p").first()).toHaveText("We’ll email you a six-digit code to verify your address.");
  await expect(page.getByRole("list", { name: "Creating your account" }).locator("[aria-current=step]")).toHaveText("Your details");
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByRole("radiogroup", { name: "Account type" }).getByLabel("Owner")).toBeChecked();
  await expect(page.getByLabel("Invitation code")).toHaveCount(0);

  const fullName = page.getByLabel("Full name");
  const email = page.getByLabel("Email address", { exact: true });
  const mobile = page.getByLabel("Mobile number");
  const password = page.locator('input[name=password]');
  await expect(fullName).toHaveAttribute("autocomplete", "name");
  await expect(fullName).toHaveAttribute("aria-required", "true");
  await expect(email).toHaveAttribute("placeholder", "name@example.com");
  await expect(email).toHaveAttribute("aria-required", "true");
  await expect(mobile).toHaveAttribute("autocomplete", "tel");
  await expect(mobile).toHaveAttribute("type", "tel");
  await expect(mobile).toHaveAttribute("aria-required", "true");
  await expect(password).toHaveAttribute("autocomplete", "new-password");
  await expect(password).toHaveAttribute("aria-required", "true");
  await expect(page.getByText("At least 10 characters. Longer is safer.")).toBeVisible();

  const dial = page.getByRole("combobox", { name: /country/i });
  await expect(dial).toHaveText("+91");
  await dial.click();
  const options = await page.getByRole("option").allTextContents();
  expect(options.length).toBeGreaterThan(2);
  expect(options[0]).toMatch(/^\+91(?!\d)/);
  for (const code of ["+1", "+44", "+971"]) await expect(page.getByRole("option").filter({ has: page.getByText(code, { exact: true }) })).toHaveCount(1);
  await page.getByRole("option").filter({ hasText: "+44" }).click();
  await expect(dial).toHaveText("+44");
  await dial.click();
  await page.getByRole("option").filter({ hasText: "+91" }).click();
  await expect(dial).toHaveText("+91");

  const primary = page.getByRole("button", { name: "Email me a code", exact: true });
  await expect(primary).toBeVisible();
  await expect(primary.locator("svg")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/auth/login");

  await fullName.fill("   ");
  const address = "signup-" + Date.now() + "@example.test";
  await email.fill(address);
  await mobile.fill("9000000102");
  await password.fill("LocalCafeDemo26!");
  await primary.click();
  await expect(fullName).toHaveAccessibleDescription(/full name/i);
  await expect(fullName).toBeFocused();
  await expect(page.getByRole("radiogroup", { name: "Account type" }).getByLabel("Owner")).toBeChecked();

  await fullName.fill("  Fictional Owner  ");
  await mobile.fill("12345");
  await primary.click();
  await expect(mobile).toHaveAccessibleDescription(/10-digit mobile/i);
  await expect(page.getByRole("radiogroup", { name: "Account type" }).getByLabel("Owner")).toBeChecked();

  await mobile.fill("9000000102");
  await password.fill("Short12!!");
  await primary.click();
  await expect(password).toHaveAccessibleDescription(/Use at least 10 characters/);
  await expect(page.getByRole("radiogroup", { name: "Account type" }).getByLabel("Owner")).toBeChecked();

  await password.fill("LocalCafeDemo26!");
  await primary.click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByLabel("Invitation code")).toHaveCount(0);
  await page.getByRole("button", { name: "Change email or request a new code" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("  Fictional Owner  ");
  await expect(page.getByLabel("Email address", { exact: true })).toHaveValue(address);
  await expect(page.getByLabel("Mobile number")).toHaveValue("9000000102");
});
