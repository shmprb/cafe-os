import { test } from "node:test";
import assert from "node:assert/strict";
import { portalNeedsSignIn, loginDestination, sessionCookies, founderDestination, operationAllowed, routeAllowed } from "../../lib/site";

test("only the founder site serves private pages and admin APIs", () => {
  for (const path of ["/sign-in", "/admin", "/admin/businesses", "/founder", "/api/admin"]) {
    assert.equal(routeAllowed(path, false), false);
    assert.equal(routeAllowed(path, true), true);
  }
  for (const path of ["/onboarding", "/auth/login", "/auth/sign-up", "/api/enquiry", "/protected/owner"]) {
    assert.equal(routeAllowed(path, true), false);
    assert.equal(routeAllowed(path, false), true);
  }
  assert.equal(operationAllowed("cafe_founder_crm", false), false);
  assert.equal(operationAllowed("cafe_founder_business_review", true), true);
  assert.equal(operationAllowed("cafe_workspace", true), false);
  assert.equal(operationAllowed("cafe_workspace", false), true);
});

test("customer and team sites isolate sign-in, pages and operations", () => {
  assert.equal(routeAllowed("/my/order", false), false);
  assert.equal(routeAllowed("/my/order", false, true), true);
  for (const path of ["/admin", "/api/enquiry", "/protected/owner", "/onboarding", "/auth/sign-up"]) {
    assert.equal(routeAllowed(path, false, true), false);
  }
  assert.equal(loginDestination("/protected/checkout", true), "/my");
  assert.equal(loginDestination("/my/history", false), "/protected");
  assert.equal(operationAllowed("cafe_join_loyalty", false, true), true);
  assert.equal(operationAllowed("cafe_join_loyalty", false), false);
  assert.equal(portalNeedsSignIn("/my/menu"), false);
  assert.equal(portalNeedsSignIn("/my/menu/"), false);
  assert.equal(portalNeedsSignIn("/my"), true);
  assert.equal(portalNeedsSignIn("/my/order"), true);
  assert.equal(portalNeedsSignIn("/my/rewards"), true);
  const scan = "/my/menu?c=01234567-89ab-cdef-0123-456789abcdef";
  assert.equal(loginDestination(scan, true), scan);
  assert.equal(loginDestination("/my/menu?c=invalid", true), "/my/menu");
  assert.equal(loginDestination("/my/order?t=" + "a".repeat(32), true), "/my/order?t=" + "a".repeat(32));
  assert.equal(sessionCookies(false, false, true).name, "mb-customer-session");
  assert.equal(operationAllowed("cafe_portal", false), false);
  assert.equal(operationAllowed("cafe_portal", false, true), true);
  assert.equal(operationAllowed("cafe_team", false, true), false);
  assert.equal(operationAllowed("cafe_claim", false, true, "cancel"), false);
  assert.equal(operationAllowed("cafe_claim", false, false, "approve"), false);
  assert.equal(operationAllowed("cafe_claim", false, true, "approve"), true);
});

test("founder login only continues to the console or CRM", () => {
  for (const path of ["/my", "/protected", "/auth/mfa?next=/my", "//example.test", "/admin/../my", "/auth/update-password"]) {
    assert.equal(founderDestination(path), "/admin");
  }
  assert.equal(founderDestination("/founder"), "/founder");
  assert.equal(founderDestination("/admin/businesses?q=private&state=active"), "/admin/businesses?state=active");
});
