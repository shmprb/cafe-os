import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listing, questions, structuredData } from "../../features/commerce/listing";
import { browserSite, listedAddress, publicAddress, rightAddress, routeAllowed, sessionCookies, siteAddress, validSiteHost } from "../../lib/site";

/** Runs with these settings only, then puts the old ones back. */
async function withSettings(settings: Record<string, string | undefined>, run: () => unknown) {
  const before = Object.fromEntries(Object.keys(settings).map((name) => [name, process.env[name]]));
  const apply = (values: Record<string, string | undefined>) => {
    for (const [name, value] of Object.entries(values)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  };
  apply(settings);
  try { await run(); } finally { apply(before); }
}

test("hosted sign-in uses the configured site and rejects cross-site requests", async () => {
  const team = "https://team.vercel.app";
  const customer = "https://customer.vercel.app";
  const founder = "https://founder.vercel.app";
  for (const [role, origin] of Object.entries({ founder, customer, team })) {
    await withSettings({
      CAFE_SITE: role, CAFE_ORIGIN: origin, CAFE_CUSTOMER_ORIGIN: customer,
      CAFE_BUILT_SITE: role, CAFE_BUILT_FOR: origin,
    }, () => {
      const host = new URL(origin).host;
      assert.equal(browserSite(host), role);
      assert.equal(validSiteHost(host), true);
      assert.equal(validSiteHost("customer.vercel.app"), role === "customer");
      if (role === "founder") {
        assert.equal(validSiteHost("team.vercel.app"), false);
        assert.equal(validSiteHost("founder.localhost:3341"), false);
      }
    });
  }
});

test("only a named HTTPS address counts as public", () => {
  for (const [value, address] of [
    ["https://maitre.app", "https://maitre.app"],
    ["https://www.maitre.co.in/", "https://www.maitre.co.in"],
    ["https://WWW.Maitre.App/some/page?x=1#y", "https://www.maitre.app"],
    ["https://xn--matre-6sa.app", "https://xn--matre-6sa.app"],
    ["https://maître.app", "https://xn--matre-6sa.app"],
  ]) assert.equal(publicAddress(value), address);
  for (const value of [
    undefined, "", " ", "http://maitre.app", "https://maitre",
    "https://localhost", "https://founder.localhost", "https://maitre.local", "https://maitre.internal", "https://pilot.test", "https://www.maitre.example", "https://router.home.arpa", "https://maitre.example.com", "https://example.org",
    "https://127.0.0.1", "https://10.0.0.4", "https://2130706433", "https://[::1]", "https://maitre.app:8443", "https://-maitre.app",
  ]) assert.equal(publicAddress(value), null, String(value));
});

test("robots and the sitemap list only the site that asks for it", async () => {
  const { default: robots } = await import("../../app/robots");
  const { default: sitemap } = await import("../../app/sitemap");
  const rules = { userAgent: "*", allow: "/", disallow: "/api/" };
  await withSettings({ CAFE_ORIGIN: "https://maitre.app/", CAFE_LISTED: "https://Maitre.app" }, () => {
    assert.deepEqual(robots(), { rules, sitemap: "https://maitre.app/sitemap.xml" });
    assert.deepEqual(sitemap(), [{ url: "https://maitre.app" }]);
  });
  for (const settings of [
    { CAFE_ORIGIN: "https://maitre.app", CAFE_LISTED: undefined },
    { CAFE_ORIGIN: "https://staging.maitre.app", CAFE_LISTED: "https://maitre.app" },
    { CAFE_ORIGIN: "http://127.0.0.1:3000", CAFE_LISTED: "http://127.0.0.1:3000" },
    { CAFE_ORIGIN: undefined, CAFE_LISTED: "https://maitre.app" },
  ]) await withSettings(settings, () => {
    assert.equal(listedAddress(), null);
    assert.deepEqual(robots(), { rules });
    assert.deepEqual(sitemap(), []);
  });
});

test("a visit to any other address goes to the right one and nowhere else", async () => {
  const at = (path: string) => { const { pathname, search } = new URL(path, "http://asked.test"); return { pathname, search }; };
  await withSettings({ CAFE_ORIGIN: "https://maitre.app" }, () => {
    for (const host of ["maitre.app", "MAITRE.app"]) assert.equal(rightAddress(host, at("/my?c=1")), null);
    for (const host of ["www.maitre.app", "10.0.0.4:3000", "maitre.app:8443", "maitre.app.other.test", "", null])
      assert.equal(rightAddress(host, at("/my/order?t=abc&x=%2F"))?.href, "https://maitre.app/my/order?t=abc&x=%2F");
    for (const pathname of ["//other.test/x", "/\\other.test", "/@other.test", "/%2F%2Fother.test", "/https://other.test"])
      assert.equal(rightAddress("www.maitre.app", { pathname, search: "?next=//other.test" })?.origin, "https://maitre.app", pathname);
  });
  await withSettings({ CAFE_ORIGIN: undefined }, () => assert.equal(rightAddress("anything.test", at("/")), null));
});

test("one way of reading the address, and a mistake in it never passes for no address", () => {
  for (const value of ["https://maitre.app", "https://maitre.app/", "https://MAITRE.app", "https://maitre.app:443", " https://maitre.app/app?x#y "]) assert.equal(siteAddress(value), "https://maitre.app", value);
  assert.equal(siteAddress("http://127.0.0.1:3000/"), "http://127.0.0.1:3000");
  for (const value of [undefined, "", "  "]) assert.equal(siteAddress(value), null);
  for (const value of ["maitre.app", "//maitre.app", "ftp://maitre.app", "data:text/plain,x", "https://", "localhost:3000"]) assert.throws(() => siteAddress(value), /CAFE_ORIGIN/, value);
});

test("sign-in cookies are for HTTPS only wherever the site is", () => {
  assert.deepEqual(sessionCookies(false, true), { sameSite: "lax", path: "/", secure: true });
  assert.deepEqual(sessionCookies(true, false), { name: "mb-founder-session", sameSite: "lax", path: "/", secure: false });
});

test("both sites answer for the icons their pages name, and nothing that only looks like one", () => {
  for (const founder of [true, false]) for (const path of ["/favicon.ico", "/icon.svg", "/icon1.png", "/apple-icon.png", "/icon", "/apple-icon"]) assert.ok(routeAllowed(path, founder), path);
  for (const path of ["/iconography", "/icons", "/icon.svg/x", "/icon.html", "/my/icon.svg", "/apple-icon.php"]) assert.ok(!routeAllowed(path, true), path);
});

test("screens are private by default and only the public page opts in", () => {
  const app = join(import.meta.dirname, "../../app");
  const files = readdirSync(app, { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file));
  assert.match(readFileSync(join(app, "layout.tsx"), "utf8"), /robots: \{ index: false, follow: false \}/);
  assert.deepEqual(files.filter((file) => /index: true/.test(readFileSync(join(app, file), "utf8"))), ["page.tsx"]);
});

test("every page names itself, so tabs, history and screen readers can tell them apart", () => {
  const app = join(import.meta.dirname, "../../app");
  const files = readdirSync(app, { recursive: true, encoding: "utf8" }).filter((file) => /(?:^|[\\/])page\.tsx$/.test(file));
  assert.ok(files.length > 30, `${files.length} pages`);
  assert.deepEqual(files.filter((file) => !/export const metadata[^=]*=\s*\{\s*title:/.test(readFileSync(join(app, file), "utf8"))), []);
  // A plain title in a layout switches off the "%s · Maître" pattern for the pages below it.
  for (const file of readdirSync(app, { recursive: true, encoding: "utf8" }).filter((name) => /layout\.tsx$/.test(name)))
    assert.doesNotMatch(readFileSync(join(app, file), "utf8"), /metadata[^=]*=\s*\{\s*title:\s*"/, file);
});

test("search results repeat what the page says and fit where they are shown", () => {
  assert.ok(listing.title.length <= 60, `title is ${listing.title.length}`);
  assert.ok(listing.description.length >= 70 && listing.description.length <= 160, `description is ${listing.description.length}`);
  const graph = structuredData("https://maitre.app")["@graph"] as Record<string, unknown>[];
  assert.deepEqual(graph.map((item) => item["@type"]), ["Organization", "WebSite", "SoftwareApplication", "FAQPage"]);
  const faq = graph[3].mainEntity as { name: string; acceptedAnswer: { text: string } }[];
  assert.deepEqual(faq.map((item) => [item.name, item.acceptedAnswer.text]), questions.map((pair) => [...pair]));
  // Nothing we cannot back: no ratings, reviews, or prices while prices are samples.
  assert.doesNotMatch(JSON.stringify(graph), /"(?:aggregateRating|review|offers|price\w*)"/i);
});
