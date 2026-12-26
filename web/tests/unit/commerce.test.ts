import { test } from "node:test";
import assert from "node:assert/strict";
import { authDestination, signUpDestination } from "../../components/auth/destinations";
import {
  DEMO_CHECKOUT,
  LANDING_PLANS,
  checkGstinFormat,
  demoTransition,
  formatPaise,
  initialDemoState,
  newRequestId,
} from "../../features/commerce/logic";
import { parseEnquiryInput } from "../../lib/validation/operations";

test("founder is a safe auth return and unsafe open redirects remain blocked", () => {
  assert.equal(authDestination("/founder", "/protected"), "/founder");
  assert.equal(authDestination("/founder?next=https%3A%2F%2Fevil.test", "/protected"), "/founder");
  assert.equal(authDestination("/auth/mfa?next=%2Ffounder", "/protected"), "/auth/mfa?next=%2Ffounder");
  assert.equal(signUpDestination("/founder"), "/auth/sign-up");
  for (const unsafe of ["//evil.test/founder", "https://evil.test/founder", "/founder/../auth/login", "/founder\\evil"]) {
    assert.equal(authDestination(unsafe, "/protected"), "/protected", `unexpected destination for ${unsafe}`);
  }
});

test("interactive demo follows the real INR 300 checkout rules with reset and decline", () => {
  assert.deepEqual(DEMO_CHECKOUT, {
    amountPaise: 30000,
    ratePerHundred: 10,
    startingPoints: 1200,
    rewardCost: 1000,
    rewardName: "Premium coffee",
    rewardSize: "Regular",
    minSpendPaise: 30000,
  });

  const initial = initialDemoState();
  assert.deepEqual(initial, { stage: "ready", available: 1200, pending: 0, held: 0 });

  const requested = demoTransition(initial, "request");
  assert.deepEqual(requested, { stage: "requested", available: 1200, pending: 0, held: 0 });

  const approved = demoTransition(requested, "approve");
  assert.deepEqual(approved, { stage: "approved", available: 200, pending: 0, held: 1000 });

  const settled = demoTransition(approved, "settle");
  assert.deepEqual(settled, { stage: "settled", available: 200, pending: 30, held: 0 });

  assert.deepEqual(demoTransition(settled, "reset"), initial);
  assert.deepEqual(demoTransition(requested, "decline"), {
    stage: "declined",
    available: 1200,
    pending: 0,
    held: 0,
  });
  assert.deepEqual(demoTransition(initial, "approve"), initial);
  assert.deepEqual(demoTransition(initial, "settle"), initial);
});

test("GSTIN is normalised and format-checked, never described as verified", () => {
  assert.deepEqual(checkGstinFormat("  "), { ok: true, value: null });
  assert.deepEqual(checkGstinFormat(" 00aaaaa0000a1z0 "), { ok: true, value: "00AAAAA0000A1Z0" });
  assert.deepEqual(checkGstinFormat("00AAAAA0000A1Z1"), { ok: true, value: "00AAAAA0000A1Z1" });

  for (const bad of ["12345", "00AAAAA0000A1Z", "00AAAAA0000A1Z00", "00AAAAA0000A1Z-"]) {
    const result = checkGstinFormat(bad);
    assert.equal(result.ok, false, `expected format failure for ${bad}`);
    if (!result.ok) {
      assert.match(result.error, /format/i);
      assert.match(result.error, /does not verify/i);
    }
  }
});

test("public enquiry input is bounded, normalised and rejects unknown or invalid fields", () => {
  const valid = parseEnquiryInput({
    name: "  Fictional Owner  ",
    email: "  OWNER@EXAMPLE.TEST ",
    topic: "invitation",
    message: "  Please share an invitation for a fictional café.  ",
    cafe_name: "  Fictional Café ",
    phone: " +91 90000 00001 ",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(valid.value, {
      name: "Fictional Owner",
      email: "owner@example.test",
      topic: "invitation",
      message: "Please share an invitation for a fictional café.",
      cafe_name: "Fictional Café",
      phone: "+91 90000 00001",
    });
  }

  const minimal = parseEnquiryInput({
    name: "Fictional Owner",
    email: "owner@example.test",
    topic: "support",
    message: "Please help with a fictional account.",
  });
  assert.equal(minimal.ok, true);
  if (minimal.ok) assert.equal(minimal.value.phone, "");

  const invalid = [
    { name: "", email: "owner@example.test", topic: "invitation", message: "Long enough message" },
    { name: "Owner", email: "not-an-email", topic: "invitation", message: "Long enough message" },
    { name: "Owner", email: "owner@example.test", topic: "other", message: "Long enough message" },
    { name: "Owner", email: "owner@example.test", topic: "demo", message: "tiny" },
    { name: "Owner", email: "owner@example.test", topic: "demo", message: "x".repeat(1501) },
    { name: "Owner", email: "owner@example.test", topic: "support", message: "Long enough message", phone: "abc" },
    { name: "Owner", email: "owner@example.test", topic: "support", message: "Long enough message", extra: true },
  ];
  for (const input of invalid) {
    assert.equal(parseEnquiryInput(input).ok, false, `expected rejection for ${JSON.stringify(input)}`);
  }
});

test("money stays in integer paise and illustrative landing prices are clear", () => {
  assert.equal(formatPaise(99900), "₹999");
  assert.equal(formatPaise(199900), "₹1,999");
  assert.equal(formatPaise(12345), "₹123.45");
  assert.equal(formatPaise(-1), "—");
  assert.equal(formatPaise(1.5), "—");

  assert.deepEqual(
    LANDING_PLANS.map((plan) => ({ code: plan.code, monthlyPaise: plan.monthlyPaise, outletLimit: plan.outletLimit })),
    [
      { code: "single-outlet", monthlyPaise: 99900, outletLimit: 1 },
      { code: "multi-outlet", monthlyPaise: 199900, outletLimit: 3 },
    ],
  );
});

test("idempotent request ids are valid UUIDs and differ between attempts", () => {
  const pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const first = newRequestId();
  const second = newRequestId();
  assert.match(first, pattern);
  assert.match(second, pattern);
  assert.notEqual(first, second);
});
