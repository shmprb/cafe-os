import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, call } from "../../lib/api";
import { authDestination, signUpDestination } from "../../components/auth/destinations";
import { authFailureMessage, invitationFailureMessage, recoveryNeedsMfa } from "../../components/auth/policy";
import {
  APPROVAL_PREFIX,
  approvalStorageKey,
  claimScopeMatches,
  clearAllApprovalReferences,
  clearApprovalReference,
  clearApprovalReferences,
  confirmBillForCurrentRules,
  failureKind,
  failureReference,
  previewPoints,
  readApprovalReferences,
  saveApprovalReference,
  terminalClaimMessage,
  type CheckoutBill,
} from "../../features/checkout/logic";

const uuid = (last: string) => `00000000-0000-4000-8000-${last.padStart(12, "0")}`;
const user = uuid("1");
const cafe = uuid("2");
const outlet = uuid("3");
const otherOutlet = uuid("4");
const otherCafe = uuid("5");
const claim = uuid("6");

class MemoryStorage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
  keys() { return [...this.values.keys()]; }
}

function bill(overrides: Partial<CheckoutBill> = {}): CheckoutBill {
  return {
    c: cafe,
    o: outlet,
    customer: uuid("7"),
    req: uuid("8"),
    rule: uuid("9"),
    amount: 30000,
    receipt_no: "M-0128",
    series: "TILL1",
    business_day: "2026-12-23",
    ...overrides,
  };
}

test("return destinations preserve safe sale, claim, cafe and kind values", () => {
  const fallback = "/protected";
  const sale = uuid("a");
  const claimId = uuid("b");
  const tableToken = "a".repeat(32);
  const cases: [string, string][] = [
    [`/my/order?t=${tableToken}`, `/my/order?t=${tableToken}`],
    [`/protected/transactions?sale=${sale}`, `/protected/transactions?sale=${sale}`],
    [`/protected/transactions?sale=${sale}&claim=${claimId}`, `/protected/transactions?sale=${sale}&claim=${claimId}`],
    [`/onboarding?kind=staff`, "/onboarding?kind=staff"],
    [`/my/history?c=${cafe}`, `/my/history?c=${cafe}`],
    ["/my/rewards?tab=available", "/my/rewards?tab=available"],
    ["/auth/update-password", "/auth/update-password"],
    [`/auth/mfa?next=${encodeURIComponent(`/protected/transactions?sale=${sale}`)}`, `/auth/mfa?next=${encodeURIComponent(`/protected/transactions?sale=${sale}`)}`],
  ];
  for (const [input, expected] of cases) assert.equal(authDestination(input, fallback), expected);
  assert.equal(authDestination("/my/order?t=bad", "/my"), "/my/order");
  assert.equal(signUpDestination("/onboarding?kind=staff"), "/auth/sign-up?kind=staff");
  assert.equal(signUpDestination("/onboarding?kind=owner"), "/auth/sign-up");
  assert.equal(signUpDestination("/protected/owner"), "/auth/sign-up");
  assert.equal(signUpDestination("https://example.test/onboarding?kind=staff"), "/auth/sign-up");
});

test("return destinations reject open redirects and sanitise nested next values", () => {
  const fallback = "/protected";
  for (const input of [
    "//example.test/protected",
    "https://example.test/protected",
    "http:/example.test/protected",
    "/\\example.test/protected",
    "/protected//example.test",
    "java" + "script:alert(1)",
    "/auth/login",
    "/protected\r\nLocation: https://example.test",
    "/protected%5c%5cexample.test",
  ]) {
    const result = authDestination(input, fallback);
    assert.equal(result, fallback, `unexpected destination for ${JSON.stringify(input)}`);
  }
  assert.equal(authDestination("/protected/transactions?next=https%3A%2F%2Fevil.test", fallback), "/protected/transactions");
  assert.equal(authDestination("/auth/mfa?next=https%3A%2F%2Fevil.test", fallback), "/auth/mfa");
});

test("only enrolled owner recovery requires the existing authenticator step", () => {
  assert.equal(recoveryNeedsMfa({ aal: "aal1", role: "owner", verifiedTotp: true, checked: true }), true);
  assert.equal(recoveryNeedsMfa({ aal: "aal1", role: "owner", verifiedTotp: false, checked: true }), true);
  assert.equal(recoveryNeedsMfa({ aal: "aal1", role: "staff", verifiedTotp: false, checked: true }), false);
  assert.equal(recoveryNeedsMfa({ aal: "aal1", role: "staff", verifiedTotp: true, checked: true }), true);
  assert.equal(recoveryNeedsMfa({ aal: "aal1", role: null, verifiedTotp: false, checked: true }), false);
  assert.equal(recoveryNeedsMfa({ aal: "aal2", role: "owner", verifiedTotp: true, checked: true }), false);
  assert.equal(recoveryNeedsMfa({ aal: "aal1", role: "owner", verifiedTotp: false, checked: false }), true);
});

test("invalid and expired code guidance explains replacement without account disclosure", () => {
  const recovery = authFailureMessage("Token has expired or is invalid", "recovery");
  assert.match(recovery, /expired|invalid/i);
  assert.match(recovery, /fresh code|new code/i);
  assert.match(recovery, /authenticator|owner|operator/i);
  assert.doesNotMatch(recovery, /does not exist|no account|unknown email/i);

  const invite = authFailureMessage("Email link is invalid or has expired", "invite");
  assert.match(invite, /replacement/i);
  assert.match(invite, /owner|operator|invit/i);

  const mfa = authFailureMessage("Invalid TOTP code entered", "mfa");
  assert.match(mfa, /expired|invalid/i);
  assert.match(mfa, /lost|replacement|owner|operator/i);

  const generic = authFailureMessage("Something unexpected", "code");
  assert.equal(generic, "Something unexpected");

  const providerLeak = "Invalid token for private.person@example.test: token has expired";
  for (const context of ["recovery", "code", "invite", "mfa"] as const) {
    const friendly = authFailureMessage(providerLeak, context);
    assert.match(friendly, /wrong or has expired/i);
    assert.doesNotMatch(friendly, /private\.person|example\.test|@/i);
  }

  assert.match(invitationFailureMessage("This invitation is unavailable for your account."), /replacement/i);
  assert.match(invitationFailureMessage("This invitation is unavailable for your account."), /owner|operator/i);
  assert.equal(invitationFailureMessage("Could not save reward."), "Could not save reward.");
});

test("shared API client retains safe error code and status", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: "The rules have changed.", code: "QUOTE_CHANGED" }), { status: 409 })) as typeof fetch;
    await assert.rejects(call("cafe_record_loyalty_sale", {}), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.message, "The rules have changed.");
      assert.equal(error.status, 409);
      assert.equal(error.code, "QUOTE_CHANGED");
      return true;
    });

    globalThis.fetch = (async () => new Response(JSON.stringify({ error: "Unsafe", code: "<script>" }), { status: 403 })) as typeof fetch;
    await assert.rejects(call("cafe_find_loyalty_customer", {}), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 403);
      assert.equal(error.code, undefined);
      return true;
    });

    globalThis.fetch = (async () => { throw new TypeError("offline"); }) as typeof fetch;
    await assert.rejects(call("cafe_record_loyalty_sale", {}), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, undefined);
      assert.match(error.message, /^Connection interrupted\./);
      assert.equal(failureKind(error), "unknown");
      return true;
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("checkout failures separate access, changed rules, uncertain replies and refusals", () => {
  assert.equal(failureKind(new ApiError("No access", { status: 403, code: "42501" })), "no_access");
  assert.equal(failureKind(new ApiError("Sign in again", { status: 401 })), "signed_out");
  assert.equal(failureKind(new ApiError("Rules changed", { status: 409, code: "QUOTE_CHANGED" })), "quote");
  assert.equal(failureKind(new ApiError("Connection interrupted. Check the saved status before retrying.")), "unknown");
  assert.equal(failureKind(new ApiError("Duplicate receipt", { status: 409, code: "DUPLICATE_RECEIPT" })), "refused");
  assert.deepEqual(failureReference(new ApiError("No access", { status: 403, code: "42501" })), { status: 403, code: "42501" });
  assert.deepEqual(failureReference(new ApiError("Unsafe", { status: 403, code: "<script>" })), { status: 403 });
});

test("rule review keeps receipt and customer, preserves idempotency when rules match, and never changes an approved reward", () => {
  const currentRule = uuid("c");
  const newReq = uuid("d");
  const original = bill({ review: "quote" });
  const changed = confirmBillForCurrentRules(original, currentRule, newReq);
  assert.equal(changed.receipt_no, original.receipt_no);
  assert.equal(changed.customer, original.customer);
  assert.equal(changed.amount, original.amount);
  assert.equal(changed.series, original.series);
  assert.equal(changed.business_day, original.business_day);
  assert.equal(changed.rule, currentRule);
  assert.equal(changed.req, newReq);
  assert.equal(changed.review, undefined);

  const sameRule = confirmBillForCurrentRules(bill({ review: "absent" }), uuid("9"), newReq);
  assert.equal(sameRule.rule, uuid("9"));
  assert.equal(sameRule.req, uuid("8"));

  const approved = bill({ claim, review: "absent" });
  const kept = confirmBillForCurrentRules(approved, currentRule, newReq);
  assert.equal(kept.rule, approved.rule);
  assert.equal(kept.claim, claim);
  assert.equal(kept.req, approved.req);
  assert.equal(kept.review, undefined);
  assert.equal(previewPoints(29999, 10), 29);
  assert.equal(previewPoints(30000, 10), 30);
  assert.equal(previewPoints(30000, 0), 0);
  assert.equal(previewPoints(-1, 10), 0);
});

test("approval reference storage is scoped, minimal and cleared on settlement or sign out", () => {
  const storage = new MemoryStorage();
  assert.equal(saveApprovalReference(storage, user, cafe, outlet, claim), true);
  const key = approvalStorageKey(user, cafe, outlet);
  assert.match(key, new RegExp("^" + APPROVAL_PREFIX));
  assert.ok(key.includes(user) && key.includes(cafe) && key.includes(outlet));
  assert.equal(storage.getItem(key), claim);
  assert.equal(storage.length, 1);
  for (const secret of ["Aarav", "9820011111", "200", "Premium coffee"]) assert.equal(storage.getItem(key)?.includes(secret), false);

  assert.equal(saveApprovalReference(storage, user, cafe, outlet, "not-a-claim"), false);
  assert.equal(saveApprovalReference(storage, "bad", cafe, outlet, claim), false);
  assert.deepEqual(readApprovalReferences(storage, user, cafe), [{ outlet, claim }]);
  assert.deepEqual(readApprovalReferences(storage, user, otherCafe), []);
  assert.deepEqual(readApprovalReferences(storage, uuid("f"), cafe), []);

  storage.setItem(approvalStorageKey(user, cafe, otherOutlet), "not-a-uuid");
  assert.deepEqual(readApprovalReferences(storage, user, cafe), [{ outlet, claim }]);

  saveApprovalReference(storage, user, cafe, otherOutlet, uuid("e"));
  clearApprovalReference(storage, user, cafe, outlet);
  assert.deepEqual(readApprovalReferences(storage, user, cafe), [{ outlet: otherOutlet, claim: uuid("e") }]);

  clearApprovalReferences(storage, user, cafe);
  assert.equal(readApprovalReferences(storage, user, cafe).length, 0);

  saveApprovalReference(storage, user, cafe, outlet, claim);
  saveApprovalReference(storage, user, otherCafe, outlet, claim);
  clearAllApprovalReferences(storage);
  assert.equal(storage.length, 0);

  assert.equal(claimScopeMatches({ c: cafe, o: outlet }, { cafe, outlet }), true);
  assert.equal(claimScopeMatches({ c: cafe, o: outlet }, { cafe, outlet: otherOutlet }), false);
  assert.equal(claimScopeMatches({ c: otherCafe, o: outlet }, { cafe, outlet }), false);
  assert.match(terminalClaimMessage("completed")?.text ?? "", /settled/i);
  assert.match(terminalClaimMessage("released")?.text ?? "", /owner|released/i);
  assert.match(terminalClaimMessage("cancelled")?.text ?? "", /cancelled/i);
  assert.equal(terminalClaimMessage("approved"), null);
});
