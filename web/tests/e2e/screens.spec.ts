import { readdirSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { buyer } from "./buyer";
import { localCode } from "./mail";
import { account, founder, rows, secondStep, signIn } from "./support/people";

/*
 * Every screen of the app, opened by the person it is for. A new page.tsx fails the first test until it has a row here.
 * Each person signs in once, in a restaurant made for this run. Nobody asks for a reward or places an order, so nothing stays held.
 */

type Person = "visitor" | "newcomer" | "customer" | "staff" | "owner before the code" | "owner" | "founder";
type Records = { name: string; receipt: string; table: string; cafe: string; restaurant: string; owner: string; staff: string };
type Screen = {
  /** The folder of the page.tsx, as in web/app. */
  page: string;
  who: Person;
  /** The address to open, when it is not the folder itself. */
  at?: (has: Records) => string;
  /** The main heading. */
  heading: string | RegExp | ((has: Records) => string);
  /** Something only this screen's own data, or its working form, can show. */
  shows: (page: Page, has: Records) => Locator;
  /** A page with no screen of its own: where it sends this person. */
  sends?: string;
  founderSite?: true;
};

const button = (name: string | RegExp) => (page: Page) => page.getByRole("button", { name, exact: typeof name === "string" });
const field = (name: string | RegExp) => (page: Page) => page.getByRole("textbox", { name });
const text = (words: string | RegExp) => (page: Page) => page.getByText(words);
const heading = (name: string | RegExp) => (page: Page) => page.getByRole("heading", { name });

const screens: Screen[] = [
  { page: "/", who: "visitor", heading: /regulars/i, shows: (page) => page.getByRole("form", { name: "Contact the founder" }) },
  { page: "/auth/login", who: "visitor", heading: "Sign in", shows: button("Sign in") },
  { page: "/auth/login", who: "visitor", at: () => "/auth/login?area=customer", heading: /sign in|points/i, shows: button("Email me a code") },
  { page: "/auth/sign-up", who: "visitor", heading: "Create your account", shows: field("Full name") },
  { page: "/auth/sign-up-success", who: "visitor", sends: "/auth/sign-up", heading: "Create your account", shows: field("Full name") },
  { page: "/auth/forgot-password", who: "visitor", heading: "Reset your password", shows: button("Email me a code") },
  { page: "/auth/error", who: "visitor", heading: "This link does not work any more", shows: (page) => page.getByRole("link", { name: "Go to sign in" }) },
  { page: "/sign-in", who: "visitor", founderSite: true, heading: "Founder sign in", shows: button("Sign in") },

  { page: "/onboarding", who: "newcomer", heading: /Choose how you will use/, shows: text("Join a restaurant’s team") },
  { page: "/onboarding", who: "newcomer", at: () => "/onboarding?kind=staff", heading: "Join the team", shows: field("Invitation code") },
  { page: "/onboarding", who: "newcomer", at: () => "/onboarding?kind=owner", heading: "Protect your owner account", shows: (page) => page.getByRole("link", { name: "Continue to two-step verification" }) },
  { page: "/auth/update-password", who: "newcomer", heading: /new password/i, shows: button("Save password") },

  { page: "/my", who: "customer", heading: (has) => has.restaurant, shows: (page) => page.getByRole("link", { name: "See rewards" }) },
  { page: "/my/rewards", who: "customer", heading: "Rewards", shows: text("Premium coffee") },
  { page: "/my/history", who: "customer", heading: "Points history", shows: (page, has) => page.getByText(has.receipt) },
  { page: "/my/account", who: "customer", heading: "Account", shows: button("Send privacy request") },
  { page: "/my/link", who: "customer", heading: "Link a restaurant", shows: field("Invitation code") },
  { page: "/my/order", who: "customer", at: (has) => "/my/order?t=" + has.table, heading: "Order at Table 1", shows: button("Add Americano") },
  { page: "/my/order", who: "customer", heading: "Order at your table", shows: (page) => page.getByRole("link", { name: "Go to my points" }) },

  { page: "/protected", who: "staff", sends: "/protected/checkout", heading: "Checkout", shows: field("Mobile number") },
  { page: "/protected/checkout", who: "staff", heading: "Checkout", shows: field("Mobile number") },
  { page: "/protected/orders", who: "staff", heading: "Orders", shows: button("New order") },
  { page: "/protected/transactions", who: "staff", heading: "My transactions", shows: (page, has) => page.getByText(has.receipt) },

  { page: "/auth/mfa", who: "owner before the code", heading: "Set up two-step verification", shows: button("Set up authenticator") },

  { page: "/protected", who: "owner", sends: "/protected/owner", heading: "Overview", shows: heading("Latest sales") },
  { page: "/protected/owner", who: "owner", heading: "Overview", shows: heading("Latest sales") },
  { page: "/protected/owner/activity", who: "owner", heading: "Activity", shows: (page) => page.getByRole("main").locator("time") },
  { page: "/protected/owner/customers", who: "owner", heading: "Customers", shows: (page, has) => page.getByText(has.name) },
  { page: "/protected/owner/marketing", who: "owner", heading: "Marketing", shows: (page) => page.getByRole("main").getByRole("heading", { level: 2 }) },
  { page: "/protected/owner/menu", who: "owner", heading: "Menu", shows: text("Americano") },
  { page: "/protected/owner/outlets", who: "owner", heading: "Outlets", shows: text("Test counter") },
  { page: "/protected/owner/recovery", who: "owner", heading: "Recovery", shows: (page) => page.getByRole("main").getByRole("heading", { level: 2 }) },
  { page: "/protected/owner/rewards", who: "owner", heading: "Rewards", shows: text("Premium coffee") },
  { page: "/protected/owner/settings", who: "owner", heading: "Settings", shows: (page, has) => page.getByRole("main").getByText(has.owner) },
  { page: "/protected/owner/subscription", who: "owner", heading: "Subscription", shows: field("Legal business name") },
  { page: "/protected/owner/tables", who: "owner", heading: "Tables & QR", shows: text("Table 1") },
  { page: "/protected/owner/team", who: "owner", heading: "Team", shows: (page, has) => page.getByText(has.staff, { exact: true }) },
  { page: "/protected/checkout", who: "owner", heading: "Checkout", shows: field("Mobile number") },
  { page: "/protected/orders", who: "owner", heading: "Orders", shows: button("New order") },
  { page: "/protected/transactions", who: "owner", heading: "Transactions", shows: (page, has) => page.getByText(has.receipt) },

  { page: "/admin", who: "founder", founderSite: true, heading: "Overview", shows: (page) => page.getByRole("link", { name: "Open inbox" }) },
  { page: "/admin/businesses", who: "founder", founderSite: true, heading: "Businesses", shows: (page, has) => page.getByRole("link", { name: has.restaurant }) },
  { page: "/admin/businesses/[id]", who: "founder", founderSite: true, at: (has) => "/admin/businesses/" + has.cafe, heading: (has) => has.restaurant, shows: heading("Who they are") },
  { page: "/founder", who: "founder", founderSite: true, heading: "Inbox", shows: (page) => page.getByRole("searchbox", { name: "Search enquiries and businesses" }) },
];

/** Every page.tsx under web/app as the address it answers. Folders in brackets or starting with @ are not part of an address. */
function pagesOfTheApp() {
  const app = join(__dirname, "../../app");
  return readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => /(?:^|[\\/])page\.(?:tsx?|jsx?|mdx)$/.test(file))
    .map((file) => "/" + dirname(file).split(sep).filter((part) => part !== "." && !/^(?:\(.*\)|@.*)$/.test(part)).join("/"))
    .sort();
}

/** Text meant for the program, never for a person: error codes, database names, error classes and empty values. */
export function rawCodes(words: string) {
  const readable = words.replace(/\S+@\S+|https?:\/\/\S+/g, " ");
  const codes = [
    /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g, // MFA_REQUIRED
    /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, // cafe_portal
    /\bPGRST\w*/g,
    /(?<![\d,.₹+-]\s?)\b(?:P000\d|(?:08|22|23|25|28|40|42|53|55|57)(?:\d{3}|P\d\d))\b(?![,.\s-]?\d)/g, // 42501 and 22P02, but not part of an amount or a phone number
    /\b[A-Z][A-Za-z]*(?:Error|Exception)\b/g, // TypeError
    /\[object \w+\]|\b(?:undefined|NaN|null|Invalid Date)\b/g,
  ];
  return [...new Set(codes.flatMap((code) => readable.match(code) ?? []))];
}

const widths = [{ width: 1366, height: 768 }, { width: 768, height: 1024 }, { width: 360, height: 740 }];
const founderSite = process.env.CAFE_FOUNDER_URL ?? "http://founder.localhost:3341";

/** Opens one screen and returns what is wrong with it, in words. */
async function look(context: BrowserContext, screen: Screen, has: Records) {
  const wrong: string[] = [];
  const page = await context.newPage();
  page.on("pageerror", (error) => wrong.push("page error: " + error.message));
  page.on("console", (message) => { if (message.type() === "error") wrong.push(`console error: ${message.text()} ${message.location().url}`); });
  await page.addInitScript(() => {
    const refused: string[] = [];
    Object.assign(window, { refused });
    document.addEventListener("securitypolicyviolation", (event) => refused.push(`${event.effectiveDirective} ${event.blockedURI}`));
  });
  const address = new URL(screen.at?.(has) ?? screen.page, screen.founderSite ? founderSite : test.info().project.use.baseURL);
  let title = "";
  try {
    await page.setViewportSize(widths[0]);
    const answer = await page.goto(address.href);
    if (answer?.status() !== 200) wrong.push("answered " + answer?.status());
    // The data first: a spinner has a heading and a title too.
    await screen.shows(page, has).filter({ visible: true }).first().waitFor({ timeout: 20_000 }).catch(() => wrong.push("its own data never showed"));
    await expect(page.locator('[role=progressbar]:not([aria-valuenow])').filter({ visible: true })).toHaveCount(0, { timeout: 10_000 }).catch(() => wrong.push("still loading"));
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const landed = new URL(page.url());
    const meant = screen.sends ?? address.pathname;
    if (landed.pathname !== meant) wrong.push(`opened ${landed.pathname} instead of ${meant}`);
    title = await page.title();
    if (!title || /^\s*Maître\s*$/.test(title)) wrong.push(`has no title of its own, only "${title}"`);
    const h1 = await page.locator("h1").filter({ visible: true }).allInnerTexts();
    const wanted = typeof screen.heading === "function" ? screen.heading(has) : screen.heading;
    if (h1.length !== 1) wrong.push(`has ${h1.length} main headings: ${JSON.stringify(h1)}`);
    else if (typeof wanted === "string" ? h1[0].trim() !== wanted : !wanted.test(h1[0])) wrong.push(`main heading is "${h1[0]}"`);

    const words = await page.evaluate(() => [
      document.body.innerText,
      ...[...document.body.querySelectorAll("[aria-label],[placeholder],[alt],[title]")].flatMap((element) =>
        ["aria-label", "placeholder", "alt", "title"].map((name) => element.getAttribute(name) ?? "")),
    ].join("\n"));
    const codes = rawCodes(title + "\n" + words);
    if (codes.length) wrong.push("shows raw codes: " + codes.join(", "));

    for (const size of widths) {
      await page.setViewportSize(size);
      // The page itself, and any area around the main heading that scrolls on its own. A table may scroll inside its own frame.
      const measure = () => page.evaluate(async () => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const root = document.documentElement;
        const around: Element[] = [];
        for (let at = document.querySelector("h1")?.parentElement; at && at !== root; at = at.parentElement) if (/auto|scroll/.test(getComputedStyle(at).overflowX)) around.push(at);
        const over = Math.max(...[root, ...around].map((area) => area.scrollWidth - (area === root ? innerWidth : area.clientWidth)));
        // Words and controls past the edge that no scrolling can reach: the page hides what does not fit.
        const cut = [...document.querySelectorAll<HTMLElement>("a,button,input,select,textarea,h1,h2,h3,h4,p,li,td,th,label")].filter((element) => {
          const { left, right, width: across, height: down } = element.getBoundingClientRect();
          if (across < 2 || down < 2 || (right <= innerWidth + 1 && left >= -1)) return false;
          if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || element.closest("[aria-hidden=true],[inert]")) return false;
          for (let at = element.parentElement; at && at !== root; at = at.parentElement) if (/auto|scroll/.test(getComputedStyle(at).overflowX) && at.scrollWidth > at.clientWidth) return false;
          return true;
        }).map((element) => (element.innerText || element.getAttribute("aria-label") || element.tagName).trim().slice(0, 40));
        return { over, cut };
      });
      // The menu slides and redraws after a change of width. Only what is still wrong once that is over counts.
      let wide = await measure();
      for (const end = Date.now() + 3000; (wide.over > 0 || wide.cut.length) && Date.now() < end; wide = await measure()) await page.waitForTimeout(100);
      if (wide.over > 0) wrong.push(`scrolls ${wide.over} pixels sideways at ${size.width} wide`);
      else if (wide.cut.length) wrong.push(`cuts off ${wide.cut.slice(0, 3).map((what) => JSON.stringify(what)).join(", ")} at ${size.width} wide`);
    }
    wrong.push(...(await page.evaluate(() => (window as unknown as { refused: string[] }).refused)).map((what) => "refused by the security policy: " + what));
    const { violations } = await new AxeBuilder({ page }).options({ resultTypes: ["violations"] }).setLegacyMode().analyze();
    for (const { id, impact, nodes } of violations) {
      if (impact === "serious" || impact === "critical") wrong.push(`${impact} accessibility problem: ${id} at ${nodes.slice(0, 3).map(({ target }) => target.join(" ")).join(" and ")}`);
    }
  } catch (failure) {
    wrong.push("could not be checked: " + (failure as Error).message.split("\n")[0]);
  }
  if (wrong.length) {
    const path = test.info().outputPath(address.pathname.replace(/\W+/g, "-").replace(/^-/, "") + ".png");
    await page.screenshot({ path, fullPage: true }).then(() => test.info().attach(address.pathname, { path }), () => undefined);
  }
  await page.close();
  return { screen, name: address.pathname + address.search.replace(/[0-9a-f]{32}/, "…"), title, wrong };
}

/** Opens every screen of one person, a few at a time, and reports them all together. */
async function lookAtAll(context: BrowserContext, who: Person, has: Records) {
  const mine = screens.filter((screen) => screen.who === who);
  const waiting = [...mine.entries()];
  const seen: Awaited<ReturnType<typeof look>>[] = [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      let found = await look(context, next[1], has);
      // The browser drops requests when the computer's own network changes, as when a container starts. That says nothing about the screen.
      for (let again = 0; again < 2 && found.wrong.some((what) => what.includes("ERR_NETWORK_CHANGED")); again++) found = await look(context, next[1], has);
      seen[next[0]] = found;
    }
  }));
  for (const { screen, name, title, wrong } of seen) {
    const twin = seen.find((other) => other.title === title && other.screen.page !== screen.page && !other.screen.sends && !screen.sends);
    if (twin && !wrong.some((what) => what.includes("no title of its own"))) wrong.push(`has the same title as ${twin.name}: "${title}"`);
    expect.soft(wrong, `${name}, opened by the ${who}`).toEqual([]);
  }
}

/** A restaurant of its own, with an owner, one staff member, a menu, a table, rewards and one customer who has points from one receipt. */
async function restaurant() {
  const [person, owner] = await Promise.all([buyer(true), account("owner")]);
  await rows("insert into public.organisation_memberships(organisation_id,user_id,role) values($1,$2,'owner')", [person.cafe, owner.id]);
  const [table] = await rows("select token from public.dining_tables where organisation_id=$1 and active limit 1", [person.cafe]);
  const has: Records = {
    name: person.name, receipt: "START-" + person.account, table: table.token, cafe: person.cafe,
    restaurant: "Test " + person.account, owner: owner.email, staff: person.staffEmail,
  };
  return { has, customer: person.account + "@cornercup.example.com" };
}
const nobody: Records = { name: "", receipt: "", table: "", cafe: "", restaurant: "", owner: "", staff: "" };

test.describe.configure({ mode: "parallel" });
test.use({ contextOptions: { reducedMotion: "reduce" } });

test("every page of the app has a row, and every row is a page of the app", () => {
  const pages = pagesOfTheApp();
  expect(pages.length).toBeGreaterThan(20);
  const listed = new Set(screens.map((screen) => screen.page));
  expect(pages.filter((page) => !listed.has(page)), "pages nobody opens: add a row for each").toEqual([]);
  expect([...listed].filter((page) => !pages.includes(page)), "rows for pages that are gone").toEqual([]);
  const sample: Records = { name: "n", receipt: "r", table: "t", cafe: "c", restaurant: "r", owner: "o", staff: "s" };
  for (const { page, at } of screens) {
    const pattern = new RegExp("^" + page.replace(/\[[^\]/]+\]/g, "[^/]+") + "$");
    expect(new URL(at?.(sample) ?? page, "http://site.test").pathname, "a row must open its own page").toMatch(pattern);
  }
});

test("raw codes are told apart from words, amounts and references", () => {
  for (const code of ["MFA_REQUIRED", "PGRST116", "TypeError: x is not a function", "AuthApiError", "42501", "22P02", "P0001", "[object Object]", "undefined", "NaN points", "cafe_portal", "Invalid Date"]) {
    expect(rawCodes("Before " + code + " after."), code).not.toEqual([]);
  }
  for (const words of ["Tables & QR", "GSTIN 00AAAAA0000A1Z0", "₹22,500 paid", "₹42501", "+91 98200 22222", "22222 98200", "Call 022-22501", "ORD-1042", "START-test-1a2b3c4d-9f0", "Error saving", "first_last@example.test", "https://a.test/my_page", "25 December, 5:30 pm", "1,200 points", "MAÎTRE"]) {
    expect(rawCodes(words), words).toEqual([]);
  }
});

test("a visitor's screens", async ({ context }) => {
  test.setTimeout(90_000);
  await lookAtAll(context, "visitor", nobody);
});

test("the screens of someone who has not joined a restaurant yet", async ({ context, page }) => {
  test.setTimeout(90_000);
  await signIn(page, "/auth/login?next=%2Fonboarding", (await account("newcomer")).email);
  await page.close();
  await lookAtAll(context, "newcomer", nobody);
});

test("a customer's screens", async ({ context, page }) => {
  test.setTimeout(90_000);
  const { has, customer } = await restaurant();
  await page.goto("/my");
  await page.getByLabel("Email address").fill(customer);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill(await localCode(customer, "sign-in code"));
  await page.getByRole("button", { name: "Verify email code" }).click();
  await expect(page).toHaveURL(/\/my$/);
  await page.close();
  await lookAtAll(context, "customer", has);
});

test("the staff screens", async ({ context, page }) => {
  test.setTimeout(90_000);
  const { has } = await restaurant();
  await signIn(page, "/auth/login?next=%2Fprotected%2Fcheckout", has.staff);
  await page.close();
  await lookAtAll(context, "staff", has);
});

test("the owner's screens, before and after the second step", async ({ context, page }) => {
  test.setTimeout(120_000);
  const { has } = await restaurant();
  await signIn(page, "/auth/login?next=%2Fprotected%2Fowner", has.owner);
  await lookAtAll(context, "owner before the code", has);
  await secondStep(page);
  await page.close();
  await lookAtAll(context, "owner", has);
});

test("the founder's screens", async ({ context, page }) => {
  test.setTimeout(90_000);
  const { has } = await restaurant();
  const person = await founder();
  try {
    await signIn(page, new URL("/sign-in", founderSite).href, person.email);
    await secondStep(page);
    await page.close();
    await lookAtAll(context, "founder", has);
  } finally {
    await person.remove();
  }
});
