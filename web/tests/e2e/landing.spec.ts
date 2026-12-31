import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { previewPoints } from "../../features/checkout/logic";

// The public page needs no database. Enquiry requests are answered by the test.
test.use({ viewport: { width: 1440, height: 900 } });

const demoOf = (page: Page) => page.getByRole("region", { name: "Interactive checkout demo" });
const formOf = (page: Page) => page.getByRole("form", { name: "Contact the founder" });

// A click anywhere in the sample brings the keyboard to it.
const select = (page: Page) => demoOf(page).getByRole("heading", { name: "At the counter" }).click();

async function open(page: Page) {
  await page.goto("/");
  // Key presses sent before React attaches its listeners would be lost.
  await page.waitForFunction(() => {
    const button = document.querySelector("#demo button");
    return button && Object.keys(button).some((key) => key.startsWith("__reactProps"));
  });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

async function expectBalances(page: Page, available: string, held: string, pending: string) {
  for (const [name, value] of Object.entries({ available, held, pending }))
    await expect(demoOf(page).locator(`[data-balance="${name}"]`)).toHaveText(value);
}

async function expectReady(page: Page) {
  await expect(demoOf(page).getByRole("button", { name: "Request Premium coffee" })).toBeVisible();
  await expectBalances(page, "1,200", "0", "0");
}

async function fillEnquiry(page: Page, message: string) {
  const form = formOf(page);
  await form.getByLabel("Your name").fill("Fictional Café Owner");
  await form.getByLabel("Email address").fill("landing@example.test");
  await form.getByLabel("Message").fill(message);
}

test("keys 1, 2 and 3 run the sale in order and 1 starts it again", async ({ page }) => {
  await open(page);
  await select(page);
  const status = demoOf(page).locator('p[role="status"]');
  await page.keyboard.press("2");
  await page.keyboard.press("3");
  await expectReady(page);

  await page.keyboard.press("1");
  await expect(status).toContainText("Waiting for customer approval");
  await page.keyboard.press("3");
  await page.keyboard.press("1");
  await expect(status).toContainText("Waiting for customer approval");
  await page.keyboard.press("2");
  await expectBalances(page, "200", "1,000", "0");
  await page.keyboard.press("3");
  await expect(status).toContainText("30 points are pending");
  await expectBalances(page, "200", "0", "30");

  await page.keyboard.press("1");
  await expect(status).toContainText("Waiting for customer approval");
  await expectBalances(page, "1,200", "0", "0");
});

test("the number keys work only while the keyboard is in the sample", async ({ page }) => {
  await open(page);
  const demo = demoOf(page);
  await page.keyboard.press("1");
  await expectReady(page);
  await page.getByRole("link", { name: "Create your account" }).focus();
  await page.keyboard.press("1");
  await expectReady(page);

  await select(page);
  for (const shortcut of ["Control+1", "Alt+1", "Meta+1"]) await page.keyboard.press(shortcut);
  await expectReady(page);

  const message = formOf(page).getByLabel("Message");
  await message.pressSequentially("123");
  await expect(message).toHaveValue("123");
  await message.blur();
  await page.keyboard.press("1");
  await expectReady(page);

  // Reached with the keyboard, and focus goes with every step.
  await demo.getByRole("button", { name: "Request Premium coffee" }).focus();
  for (const [key, next] of [["1", "Approve as customer"], ["2", "Save POS receipt"], ["3", "Start again"]]) {
    await page.keyboard.press(key);
    await expect(demo.getByRole("button", { name: next })).toBeFocused();
  }
});

test("the dome keeps to its pictures when less motion or less data is asked for", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await select(page);
  for (const key of ["1", "2", "3"]) await page.keyboard.press(key);
  const dome = demoOf(page).locator("[data-live]");
  await expect(dome.locator("img").last()).toHaveCSS("opacity", "1");
  await expect(dome.locator("canvas")).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true, effectiveType: "4g" } }));
  await open(page);
  await expect(dome.locator("canvas")).toHaveCount(0);
});

test("declining a reward leaves the points unchanged", async ({ page }) => {
  await open(page);
  const demo = demoOf(page);
  await demo.getByRole("button", { name: "Request Premium coffee" }).click();
  await demo.getByRole("button", { name: "Decline reward" }).click();
  await expect(demo.locator('p[role="status"]')).toContainText("declined");
  await expect(demo.getByRole("button", { name: "Start again" })).toBeFocused();
  await expectBalances(page, "1,200", "0", "0");
});

test("the planner follows the checkout rounding rule from the keyboard", async ({ page }) => {
  await open(page);
  const planner = page.locator("#rewards");
  const bill = planner.getByRole("slider", { name: "Usual bill" });
  const rate = planner.getByRole("slider", { name: "Points per ₹100" });
  const visits = planner.getByRole("slider", { name: "Visits" });
  async function expectTotal(rupees: number, points: number, count: number, reward: RegExp) {
    await expect(bill).toHaveAttribute("aria-valuenow", String(rupees));
    await expect(rate).toHaveAttribute("aria-valuenow", String(points));
    await expect(visits).toHaveAttribute("aria-valuenow", String(count));
    const total = previewPoints(rupees * 100, points) * count;
    await expect(planner.getByText(`${total.toLocaleString("en-IN")} points,`)).toContainText(reward);
  }
  await expectTotal(300, 10, 17, /free dessert/);
  // 17.5 points a visit must round down on every visit, not once at the end.
  await bill.press("ArrowRight");
  await rate.press("Home");
  await expectTotal(350, 5, 17, /free coffee/);
  await bill.press("Home");
  await visits.press("Home");
  await expectTotal(100, 5, 1, /245 short of the first reward/);
  for (const slider of [bill, rate, visits]) await slider.press("End");
  await expectTotal(1000, 25, 40, /free dinner for two/);
});

test("the order ticket moves through every step and starts again", async ({ page }) => {
  await open(page);
  const tables = page.locator("#tables");
  const current = tables.locator('[aria-current="step"]');
  await expect(current).toHaveText("Preparing");
  for (const [button, step] of [
    ["Mark as ready", "Ready"],
    ["Mark as served", "Served"],
    ["Start a new order", "Received"],
    ["Mark as preparing", "Preparing"],
  ]) {
    await tables.getByRole("button", { name: button }).click();
    await expect(current).toHaveText(step);
  }
});

test("section links work across navigation layouts", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const menu = page.getByRole("button", { name: "Open navigation" });
  for (const width of [1440, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    if (width < 768) await expect(menu).toBeVisible();
    else await expect(menu).toBeHidden();
    for (const name of ["Marketing", "Pricing"]) {
      if (width < 768) await menu.click();
      await page.getByRole("link", { name, exact: true }).click();
      const id = name.toLowerCase();
      await expect(page).toHaveURL(new RegExp(`#${id}$`));
      await expect(page.locator(`#${id} h2`)).toBeInViewport();
    }
  }
});

test("a plan link chooses its topic and an enquiry recovers from a failed save", async ({ page }) => {
  const bodies: Record<string, string>[] = [];
  let status = 503;
  let release = () => {};
  await page.route("**/api/enquiry", async (route) => {
    bodies.push(route.request().postDataJSON());
    await new Promise<void>((done) => { release = done; });
    await route.fulfill({ status, json: status === 200 ? { ok: true } : { error: "Unable to save this request." } });
  });
  await open(page);
  const form = formOf(page);
  const topic = form.getByRole("combobox", { name: "Topic" });
  await page.getByRole("link", { name: "Request Multi-outlet" }).click();
  await expect(topic).toHaveText("Multi-outlet");
  await expect(form).toBeInViewport();

  await fillEnquiry(page, "  Two fictional counters, please.  ");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(form.getByRole("button", { name: "Saving…" })).toBeDisabled();
  release();
  await expect(form.locator('div[role="status"]')).toContainText("Your message was not saved");
  await expect(form.getByLabel("Email address")).toHaveValue("landing@example.test");
  await expect(topic).toHaveText("Multi-outlet");

  status = 200;
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(form.getByRole("button", { name: "Saving…" })).toBeDisabled();
  release();
  await expect(form.locator('div[role="status"]')).toContainText("Message saved.");
  await expect(form.getByLabel("Message")).toHaveValue("");
  expect(bodies).toHaveLength(2);
  for (const body of bodies)
    expect(body).toMatchObject({
      name: "Fictional Café Owner",
      email: "landing@example.test",
      topic: "invitation",
      message: "Multi-outlet — Two fictional counters, please.",
    });
});

test("text and controls fit phone, tablet and desktop widths", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  for (const width of [320, 360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `page at ${width}`).toBe(true);
    // The page clips sideways overflow, so also look for content cut off at either edge.
    const cut = await page.locator("h1, h2, h3, p, a, button, label, input, select, textarea, li, dd, summary").evaluateAll((all) =>
      all.filter((element) => {
        const box = element.getBoundingClientRect();
        return !element.closest('[aria-hidden="true"]') && box.width > 0 && (box.left < -1 || box.right > innerWidth + 1);
      }).map((element) => `${element.tagName}: ${element.textContent?.slice(0, 40)}`));
    expect(cut, `cut off at ${width}`).toEqual([]);
    const short = await page.locator("#demo span, #outlets span").evaluateAll((all) =>
      all.filter((element) => {
        const style = getComputedStyle(element);
        // The compact stepper keeps a one-pixel label for screen readers.
        if (element.clientWidth <= 1 && element.clientHeight <= 1) return false;
        return element.scrollWidth > element.clientWidth + 1 && style.textOverflow === "ellipsis";
      }).map((element) => element.textContent));
    expect(short, `shortened at ${width}`).toEqual([]);
  }
});

test("reduced motion jumps to each result and leaves nothing moving", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const seen = await demoOf(page).locator('[data-balance="available"]').evaluateHandle((element) => {
    const values: string[] = [];
    new MutationObserver(() => values.push(element.textContent!)).observe(element, { childList: true, characterData: true, subtree: true });
    return values;
  });
  await select(page);
  for (const key of ["1", "2", "3"]) await page.keyboard.press(key);
  await expectBalances(page, "200", "0", "30");
  expect(await seen.jsonValue()).toEqual(["200"]);
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
});

test("the page has no serious accessibility problems before or after use", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/enquiry", (route) => route.fulfill({ json: { ok: true } }));
  await open(page);
  async function scan(state: string) {
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ rule: v.id, where: v.nodes.map((n) => `${n.target.join(" ")}: ${n.any[0]?.message ?? ""}`) }));
    expect(serious, state).toEqual([]);
  }
  await scan("first view");
  await expect(page.getByRole("contentinfo")).toBeVisible();
  await expect(page.getByRole("main").locator("footer")).toHaveCount(0);
  await select(page);
  for (const key of ["1", "2", "3"]) await page.keyboard.press(key);
  await expectBalances(page, "200", "0", "30");
  await page.getByRole("button", { name: "Do I need to replace my POS?" }).click();
  await fillEnquiry(page, "A fictional message.");
  await formOf(page).getByRole("button", { name: "Send message" }).click();
  await expect(formOf(page).locator('div[role="status"]')).toContainText("Message saved.");
  await scan("after a sale and an enquiry");
  await page.setViewportSize({ width: 360, height: 800 });
  await scan("phone");
});

test("spending at one branch updates the other branch", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Spend 500 points at Market Road" }).click();
  await expect(page.getByText("Aarav spent 500 at Market Road. Riverside shows 700 too.")).toBeVisible();
  const street = page.getByRole("button", { name: "Spend 500 points at Riverside" }).locator("xpath=ancestor::*[contains(@class,'astryx-card')]");
  await expect(street).toContainText("700");
});

test("keyboard focus stays visible and survives sending the form", async ({ page }) => {
  await page.route("**/api/enquiry", (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto("/");
  const form = page.getByRole("form", { name: "Contact the founder" });
  await form.getByLabel("Your name").fill("Fictional Owner");
  await form.getByLabel("Email address").fill("owner@example.test");
  await form.getByLabel("Message").fill("Please arrange a fictional demo.");
  await page.keyboard.press("Tab");
  const send = form.getByRole("button");
  await expect(send).toBeFocused();
  await expect(send).not.toHaveCSS("outline-style", "none");
  await page.keyboard.press("Enter");
  await expect(form.locator('div[role="status"]')).toContainText("Your message was not saved");
  await expect(send).toBeFocused();
});
