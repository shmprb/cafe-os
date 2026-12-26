import { expect, test } from "@playwright/test";
import { buyer } from "./buyer";
import { localCode } from "./mail";

test("team login presents Motherboard welcome, actions, footer links and OTP toggle", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.name));

  await page.goto("/auth/login?next=%2Fonboarding%3Fkind%3Dstaff");
  await expect(page.locator(".auth-login")).toBeVisible();
  await expect(page.locator(".auth-tabs")).toHaveCount(0);
  await expect(page.locator(".auth-icon")).toHaveCount(0);

  const welcome = page.locator("header.auth-welcome");
  await expect(welcome).toBeVisible();
  const avatar = welcome.locator("span.auth-avatar");
  await expect(avatar).toHaveAttribute("aria-hidden", "true");
  await expect(avatar).toHaveText("");
  await expect(welcome.locator("h1 br")).toHaveCount(1);
  await expect(welcome.locator("h1")).toContainText("Welcome back!");
  await expect(welcome.locator("h1")).toContainText("Happy to serve you again.");

  const email = page.getByLabel("Email address");
  const password = page.locator('input[name=password]');
  await expect(email).toHaveAttribute("placeholder", "Enter registered email");
  await expect(password).toHaveAttribute("placeholder", "Password");
  await expect(password).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");

  const actions = page.locator(".auth-actions");
  const otpButton = actions.getByRole("button", { name: "Login with OTP instead" });
  await expect(otpButton).toHaveAttribute("type", "button");
  await expect(actions.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/auth/forgot-password");

  const primary = page.getByRole("button", { name: "Login to your Motherboard account", exact: true });
  await expect(primary).toBeVisible();
  await expect(primary.locator("svg")).toHaveCount(0);

  const footer = page.locator(".auth-alt").filter({ hasText: "Don't have an account?" });
  await expect(footer).toContainText("Don't have an account? Sign up");
  await expect(footer.getByRole("link", { name: "Sign up", exact: true })).toHaveAttribute("href", "/auth/sign-up?kind=staff");
  const customerLink = page.getByRole("link", { name: "Customer sign in" });
  await expect(customerLink).toHaveAttribute("href", "/auth/login?area=customer");
  expect(
    await page.evaluate(() => {
      const footerText = [...document.querySelectorAll(".auth-alt")].find((element) =>
        element.textContent?.includes("Don't have an account?"),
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
  await expect(page.locator(".auth-login")).toBeVisible();
  await expect(page.locator("input[name=password]")).toHaveCount(0);
  await expect(email).toHaveValue("owner@example.test");
  await expect(page.getByRole("button", { name: "Login with OTP instead" })).toHaveCount(0);
  await page.getByRole("button", { name: "Login with password instead" }).click();
  await expect(page.locator("input[name=password]")).toHaveAttribute("placeholder", "Password");
  await expect(page.getByLabel("Email address")).toHaveValue("owner@example.test");
  expect(errors).toEqual([]);
});

test("team login OTP verifies an existing account and keeps its destination", async ({ page }) => {
  const person = await buyer(true);
  await page.goto("/protected/checkout");
  await expect(page).toHaveURL(/\/auth\/login\?next=%2Fprotected%2Fcheckout$/);
  await expect(page.locator(".auth-login")).toBeVisible();

  await page.locator('input[name=email]').fill(person.staffEmail);
  await page.getByRole("button", { name: "Login with OTP instead" }).click();
  await expect(page.locator("input[name=password]")).toHaveCount(0);
  await page.getByRole("button", { name: "Login to your Motherboard account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText(person.staffEmail, { exact: false })).toBeVisible();
  await page.getByLabel("6-digit code").fill(await localCode(person.staffEmail, "sign-in code"));
  await page.getByRole("button", { name: "Verify email code" }).click();
  await expect(page).toHaveURL(/\/protected\/checkout$/);
  await expect(page.getByLabel("Mobile number")).toBeVisible();
});

test("signup form validates name and Indian mobile digits and moves invitation type to step two", async ({ page }) => {
  await page.goto("/auth/sign-up");
  await expect(page.locator(".auth-signup")).toBeVisible();
  const intro = page.locator("header.auth-intro");
  await expect(intro).toBeVisible();
  await expect(intro.locator("h1")).toContainText("Get Started - It's Free");
  await expect(intro.locator("h1 em")).toHaveText("It's Free");
  await expect(intro.locator("p")).toHaveText("Take the first step towards growing your business");
  await expect(page.locator(".auth-tabs")).toHaveCount(0);
  await expect(page.getByLabel("Invitation type")).toHaveCount(0);
  await expect(page.getByLabel("Invitation code")).toHaveCount(0);

  const fullName = page.getByLabel("Full Name");
  const email = page.getByLabel("Email", { exact: true });
  const mobile = page.getByLabel("Mobile Number");
  const password = page.locator('input[name=password]');
  await expect(fullName).toHaveAttribute("placeholder", "First & last name");
  await expect(fullName).toHaveAttribute("required", "");
  await expect(email).toHaveAttribute("placeholder", "Enter email");
  await expect(email).toHaveAttribute("required", "");
  await expect(mobile).toHaveAttribute("placeholder", "Enter mobile number");
  await expect(mobile).toHaveAttribute("type", "tel");
  await expect(mobile).toHaveAttribute("required", "");
  await expect(password).toHaveAttribute("placeholder", "Create a safe password");
  await expect(password).toHaveAttribute("minlength", "10");
  await expect(password).toHaveAttribute("required", "");
  await expect(page.getByText("At least 10 characters, but longer is better")).toBeVisible();

  const phone = page.locator("div.auth-phone");
  await expect(phone).toHaveAttribute("data-dial", "+91");
  const dial = phone.getByRole("combobox", { name: /country/i });
  await expect(dial).toHaveValue("+91");
  const options = await dial.locator("option").evaluateAll((elements) =>
    elements.map((element) => ({
      value: (element as HTMLOptionElement).value,
      text: element.textContent,
    })),
  );
  expect(options.length).toBeGreaterThan(2);
  expect(options[0]).toEqual({ value: "+91", text: "+91" });
  expect(options.map((option) => option.value)).toEqual(expect.arrayContaining(["+1", "+44", "+971"]));
  await dial.selectOption("+44");
  await expect(phone).toHaveAttribute("data-dial", "+44");
  await dial.selectOption("+91");
  await expect(phone).toHaveAttribute("data-dial", "+91");

  const primary = page.getByRole("button", { name: "Sign up today for free", exact: true });
  await expect(primary).toBeVisible();
  await expect(primary.locator("svg")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/auth/login");

  await fullName.fill("   ");
  await email.fill("signup-validation@example.test");
  await mobile.fill("9000000102");
  await password.fill("LocalCafeDemo26!");
  await primary.click();
  await expect(page.locator("form.auth-form").getByRole("alert")).toContainText(/full name/i);
  await expect(page.getByLabel("Invitation type")).toHaveCount(0);

  await fullName.fill("  Fictional Owner  ");
  await mobile.fill("12345");
  await primary.click();
  await expect(page.locator("form.auth-form").getByRole("alert")).toContainText(/10-digit mobile/i);
  await expect(page.getByLabel("Invitation type")).toHaveCount(0);

  await mobile.fill("9000000102");
  await primary.click();
  await expect(page.getByRole("heading", { name: "Enter your invitation code" })).toBeVisible();
  await expect(page.getByLabel("Invitation type")).toHaveValue("owner");
  await expect(page.getByLabel("Invitation code")).toBeVisible();
  const order = await page.evaluate(() => {
    const fields = [...document.querySelectorAll(".auth-form .field")];
    return {
      type: fields.findIndex((field) => field.textContent?.includes("Invitation type")),
      code: fields.findIndex((field) => field.textContent?.includes("Invitation code")),
    };
  });
  expect(order.type).toBeGreaterThanOrEqual(0);
  expect(order.type).toBeLessThan(order.code);

  await page.getByRole("button", { name: "Edit account details" }).click();
  await expect(page.getByLabel("Full Name")).toHaveValue("  Fictional Owner  ");
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("signup-validation@example.test");
  await expect(page.getByLabel("Mobile Number")).toHaveValue("9000000102");
});
