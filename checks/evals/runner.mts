import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { authDestination } from "../../web/components/auth/destinations";
import { paidPaise } from "../../web/components/loyalty/format";
import { operation } from "../../web/lib/validation/operations";

const fallback = "/protected";
const checkout = {
  c: "11111111-1111-4111-8111-111111111111",
  o: "22222222-2222-4222-8222-222222222222",
  customer: "33333333-3333-4333-8333-333333333333",
  req: "44444444-4444-4444-8444-444444444444",
  rule: "55555555-5555-4555-8555-555555555555",
  amount: 29999,
  receipt_no: "  M-0128  ",
};
const submit = (params: Record<string, unknown>) => operation({ op: "cafe_record_loyalty_sale", params });

const observed = {
  "subtotal-integer-paise": paidPaise("299.99"),
  "subtotal-extra-precision": paidPaise("299.999"),
  "checkout-preserves-request-and-receipt": submit(checkout),
  "checkout-fractional-paise": submit({ ...checkout, amount: 29999.5 }),
  "checkout-least-privilege-input": submit({ ...checkout, role: "owner" }),
  "unknown-browser-operation": operation({ op: "cafe_issue_owner_invite", params: {} }),
  "verified-customer-destination": authDestination("/my/rewards?tab=available", fallback),
  "offsite-auth-destination": authDestination("https://example.test/my/rewards", fallback),
};

const args = process.argv.slice(2);
if (args.length === 0) {
  console.log(JSON.stringify(observed, null, 2));
} else if (args.length === 1 && args[0] === "--regression-lock") {
  const expected = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8"));
  const names = new Set([...Object.keys(observed), ...Object.keys(expected)]);
  const actualByName: Record<string, unknown> = observed;
  for (const name of names) {
    if (!Object.hasOwn(observed, name) || !Object.hasOwn(expected, name)) {
      console.error("Acceptance case differs from lock: " + name);
      process.exitCode = 1;
      continue;
    }
    try {
      assert.deepStrictEqual(actualByName[name], expected[name]);
      console.log("PASS " + name);
    } catch (error) {
      if (!(error instanceof assert.AssertionError)) throw error;
      console.error("FAIL " + name + "\n" + error.message);
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) console.log(names.size + "/" + names.size + " locked acceptance cases passed.");
} else {
  console.error("Usage: node checks/gate.mjs --eval [--regression-lock]");
  process.exitCode = 2;
}
