import { test } from "node:test";
import assert from "node:assert/strict";
import { authDestination } from "../../components/auth/destinations";
import { adminOperation, directoryFilters, directoryHref } from "../../lib/validation/admin";

const id = "00000000-0000-4000-8000-000000000123";
const at = "2026-12-26T10:00:00.000+05:30";

test("admin deep links return from sign-in and MFA, but arbitrary paths and unsafe destinations do not", () => {
  const detail = `/admin/businesses/${id}`;
  assert.equal(authDestination("/admin", "/protected"), "/admin");
  assert.equal(authDestination("/admin?days=7&next=//evil.example", "/protected"), "/admin?days=7");
  assert.equal(
    authDestination("/admin/businesses?review=pending&state=inactive&q=private&role=admin", "/protected"),
    "/admin/businesses?state=inactive&review=pending",
  );
  assert.equal(authDestination(detail, "/protected"), detail);
  assert.equal(
    authDestination(`/auth/mfa?next=${encodeURIComponent(detail)}`, "/protected"),
    `/auth/mfa?next=${encodeURIComponent(detail)}`,
  );
  assert.equal(authDestination("/admin/businesses/not-a-uuid", "/protected"), "/protected");
  assert.equal(authDestination("/admin/settings", "/protected"), "/protected");
  assert.equal(authDestination("/admin//businesses", "/protected"), "/protected");
  assert.equal(authDestination("//evil.example/admin", "/protected"), "/protected");
  assert.equal(authDestination("/admin%2fbusinesses", "/protected"), "/protected");
});

test("admin API operation allowlist rejects tenant operations, extra fields and unbounded pagination", () => {
  assert.equal(adminOperation({ op: "cafe_admin_overview", params: { p_days: 9999 } }), null);
  assert.ok(adminOperation({ op: "cafe_admin_overview", params: { p_days: 90 } }));
  assert.ok(adminOperation({ op: "cafe_admin_access", params: {} }));
  assert.ok(adminOperation({ op: "cafe_admin_business_detail", params: { p_business: id } }));
  assert.equal(adminOperation({ op: "cafe_founder_crm", params: {} }), null);
  assert.equal(adminOperation({ op: "cafe_admin_access", params: { role: "super_admin" } }), null);
  assert.equal(adminOperation({ op: "cafe_admin_business_list", params: { p_limit: 51 } }), null);
  assert.equal(adminOperation({ op: "cafe_admin_business_list", params: { p_state: "suspended" } }), null);
  assert.equal(adminOperation({ op: "cafe_admin_business_list", params: { p_before_id: id } }), null);
  assert.equal(adminOperation({ op: "cafe_admin_business_list", params: { p_search: "a".repeat(101) } }), null);
  assert.ok(adminOperation({ op: "cafe_admin_business_list", params: { p_before_id: id, p_before_at: at } }));
});

test("business directory validates filters and cursors, preserving useful filters on pagination", () => {
  const filters = directoryFilters({
    q: " Corner Cup ",
    state: "active",
    review: "pending",
    before: at,
    cursor: id,
  });
  assert.deepEqual(filters, {
    p_search: "Corner Cup",
    p_state: "active",
    p_review: "pending",
    p_before_at: at,
    p_before_id: id,
    p_limit: 25,
  });
  const next = new URL(directoryHref(filters, { at, id }), "https://example.test");
  assert.equal(next.searchParams.get("q"), "Corner Cup");
  assert.equal(next.searchParams.get("review"), "pending");
  assert.equal(next.searchParams.get("cursor"), id);
  assert.equal(new URL(directoryHref(filters), "https://example.test").searchParams.has("cursor"), false);
  const invalid = directoryFilters({ q: "search", before: "invalid", cursor: id, state: "invalid" });
  assert.equal(invalid.p_search, "search");
  assert.equal(invalid.p_before_id, null);
  assert.equal(invalid.p_state, "all");
  assert.equal(directoryFilters({ q: "a".repeat(500) }).p_search.length, 100);
});
