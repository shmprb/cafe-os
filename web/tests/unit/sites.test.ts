import { test } from "node:test";
import assert from "node:assert/strict";
import { founderDestination, operationAllowed, routeAllowed } from "../../lib/site";

test("only the founder site serves private pages and admin APIs", () => {
  for (const path of ["/sign-in", "/admin", "/admin/businesses", "/founder", "/api/admin"]) {
    assert.equal(routeAllowed(path, false), false);
    assert.equal(routeAllowed(path, true), true);
  }
  for (const path of ["/my", "/onboarding", "/auth/login", "/auth/sign-up", "/api/enquiry", "/protected/owner"]) {
    assert.equal(routeAllowed(path, true), false);
    assert.equal(routeAllowed(path, false), true);
  }
  assert.equal(operationAllowed("cafe_founder_crm", false), false);
  assert.equal(operationAllowed("cafe_founder_business_review", true), true);
  assert.equal(operationAllowed("cafe_workspace", true), false);
  assert.equal(operationAllowed("cafe_workspace", false), true);
});

test("founder login only continues to the console or CRM", () => {
  for (const path of ["/my", "/protected", "/auth/mfa?next=/my", "//example.test", "/admin/../my", "/auth/update-password"]) {
    assert.equal(founderDestination(path), "/admin");
  }
  assert.equal(founderDestination("/founder"), "/founder");
  assert.equal(founderDestination("/admin/businesses?q=private&state=active"), "/admin/businesses?state=active");
});
