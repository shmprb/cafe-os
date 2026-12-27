import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { authDestination } from "../../components/auth/destinations";
import { formatPaise } from "../../features/commerce/logic";
import { blank, checkEnquiry, failureAdvice, limits, topics } from "../../features/commerce/enquiry-rules";
import { money } from "../../components/loyalty/format";
import { MESSAGE_LIMIT, parseEnquiryInput } from "../../lib/validation/enquiry";
import { operation } from "../../lib/validation/operations";
import { limit } from "../../lib/validation/typed";

const id = "00000000-0000-4000-8000-000000000001", other = "11111111-1111-4111-8111-111111111111";
type Params = Record<string, unknown>;
const send = (op: string, params: Params) => operation({ op: "cafe_" + op, params }) !== null;

const menu: Params = { c: id, op: "save", item_name: "Dal", description: "", category: "Mains", price: 100 };
const sale: Params = { c: id, o: id, customer: id, req: id, amount: 100, rule: id, receipt_no: "1", series: "A" };
const person: Params = { p_cafe: id, p_outlet: id, p_phone: "+919000000001", p_name: "Asha", agree: true };
const profile: Params = { c: id, legal_name: "A", contact_email: "a@example.com", contact_phone: "", gstin: "", address: "" };
const brand: Params = { title: "A", colour: "#000000", logo: "", review: "", reward: "" };
const campaign: Params = { id, title: "A", body: "A", gift: "", channel: "sms", audience: "all", recurring: false, starts: null, template: "", rate: 0 };
const marketing = (action: string, payload: Params) => send("marketing", { c: id, action, payload });
const reasons = (text: string) => send("order_update", { order_id: id, action: "cancel", reason: text }) && send("claim", { claim: id, op: "release", reason: text })
  && send("reverse_loyalty_sale", { c: id, sale: id, reason: text, req: id }) && send("close_case", { c: id, case_id: id, reason: text });
const names = (text: string) => send("menu_manage", { ...menu, item_name: text }) && send("manage_team", { c: id, op: "add_outlet", outlet_name: text }) && send("close_case", { c: id, case_id: id, reason: "A", corrected_name: text });

/** How a form cuts each field, and the requests that carry it. Forms move between files, so only the words are looked up. */
const fields: Record<string, (text: string) => boolean> = {
  'set("name", limit(': names,
  'set("description", limit(': (text) => send("menu_manage", { ...menu, description: text }),
  'set("category", limit(': (text) => send("menu_manage", { ...menu, category: text }),
  'set("label", limit(': (text) => send("manage_table", { c: id, op: "add", outlet: id, label: text }),
  "setSize(limit(": (text) => send("reward", { c: id, op: "save", item_name: "Tea", serving: text, price: 1, min_paise: 1 }),
  "setReceipt(limit(": (text) => send("record_loyalty_sale", { ...sale, receipt_no: text }),
  "onReceipt(limit(": (text) => send("record_loyalty_sale", { ...sale, receipt_no: text }),
  "setSeries(limit(": (text) => send("record_loyalty_sale", { ...sale, series: text }),
  "onSeries(limit(": (text) => send("record_loyalty_sale", { ...sale, series: text }),
  "setName(limit(": (text) => send("register_loyalty_customer", { ...person, p_name: text }),
  "setRegisterName(limit(": (text) => send("register_loyalty_customer", { ...person, p_name: text }),
  "setReason(limit(": reasons,
  'set("reason", limit(': reasons,
  "setSearch(limit(": (text) => send("directory", { c: id, search: text }),
  "search: limit(": (text) => send("history", { c: id, search: text }),
  'set("evidence", limit(': (text) => send("issue_link", { c: id, customer: id, email_address: "a@example.com", evidence: text }),
  'set("legal_name", limit(': (text) => send("business_profile_save", { ...profile, legal_name: text }),
  'set("address", limit(': (text) => send("business_profile_save", { ...profile, address: text }),
  "title: limit(": (text) => marketing("brand", { ...brand, title: text }),
  "review: limit(": (text) => marketing("brand", { ...brand, review: text }),
  "=> set(limit(value": (text) => marketing("brand", { ...brand, reward: text }),
  "setTitle(limit(": (text) => marketing("create", { ...campaign, title: text }),
  "setBody(limit(": (text) => marketing("create", { ...campaign, body: text }),
  "setGift(limit(": (text) => marketing("create", { ...campaign, gift: text }),
  "setTemplate(limit(": (text) => marketing("create", { ...campaign, template: text }),
  "setSms(limit(": (text) => marketing("channels", { sms_header: text, wa_header: "" }),
  "setWa(limit(": (text) => marketing("channels", { sms_header: "", wa_header: text }),
  "write(limit(": (text) => send("club", { c: id, action: "feedback", payload: { stars: 5, note: text } }),
  "note: limitText(": (text) => send("founder_enquiry_update", { eid: id, new_status: "new", note: text })
    && send("founder_business_review", { c: id, new_status: "pending", note: text, profile_version: "2026-12-26T00:00:00Z" }),
};

test("each form stops at the length the server accepts, in letters and in emoji", () => {
  const web = new URL("../../", import.meta.url);
  const source = ["components", "features"].flatMap((folder) => readdirSync(new URL(folder, web), { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`))
    .filter((file) => file.endsWith(".tsx")).map((file) => readFileSync(new URL(file, web), "utf8")).join("\n");
  let checked = 0;
  for (const [words, accepts] of Object.entries(fields)) {
    const found = source.split(words).slice(1).map((after) => Number(/^(?:[^(),]|\([^()]*\))*, (\d+)\)/.exec(after)?.[1]));
    assert.ok(found.every(Boolean), `no number after ${words}`);
    checked += found.length;
    for (const max of found) for (const letter of ["a", "🍛", "क"]) {
      assert.equal(accepts(limit(letter.repeat(max + 1), max)), true, `the server refuses ${max} after ${words}`);
      assert.equal(accepts(letter.repeat(max + 1)), false, `the server takes more than ${max} after ${words}`);
    }
  }
  assert.ok(checked >= 20, `only ${checked} fields were found, so their words have changed`);
});

const visitor = { ...blank, name: "Fictional Owner", email: "owner@example.test", message: "Please share an invitation." };

test("an enquiry of any length and topic either fits or marks its field", () => {
  assert.equal(limits.message + "Single outlet — ".length, MESSAGE_LIMIT);
  for (const topic of topics) {
    for (const letter of ["a", "🍛", "e\u0301", "👨‍👩‍👧‍👦"]) for (const length of [limits.message - 1, limits.message, limits.message + 1, MESSAGE_LIMIT - 1, MESSAGE_LIMIT, MESSAGE_LIMIT + 1, 5000]) {
      const message = limit(Array.from(letter.repeat(length)).slice(0, length).join(""), limits.message);
      const { enquiry, wrong } = checkEnquiry(topic, { ...visitor, message });
      assert.equal(wrong, undefined, `${topic} ${length}`);
      assert.ok(enquiry && enquiry.message.startsWith(`${topic} — `) && Array.from(enquiry.message).length <= MESSAGE_LIMIT);
      assert.deepEqual(parseEnquiryInput(JSON.parse(JSON.stringify(enquiry))), { ok: true, value: enquiry }, "the server reads the same values again");
    }
  }
  const request = { name: "A", email: "a@example.com", topic: "support" };
  for (const letter of ["a", "🍛"]) for (const [length, ok] of [[4, false], [5, true], [1499, true], [1500, true], [1501, false]] as const)
    assert.equal(parseEnquiryInput({ ...request, message: letter.repeat(length) }).ok, ok, `${length}`);
});

test("each enquiry problem is shown on its own field and nothing is sent", () => {
  const wrongFields = (values: Partial<typeof blank>) => Object.keys(checkEnquiry("Demo", { ...visitor, ...values }).wrong ?? {});
  assert.deepEqual(wrongFields({}), []);
  assert.deepEqual(wrongFields(blank).sort(), ["email", "message", "name"]);
  for (const phone of ["(080) 2222 3333", "98765.43210", "+91 98765 43210", "०९८७६५ ४३२१०", "", "  "]) assert.deepEqual(wrongFields({ phone }), [], phone);
  for (const phone of ["12345", "call me", "080 2222 3333 ext 4"]) assert.deepEqual(wrongFields({ phone }), ["phone"], phone);
  for (const email of ["josé@example.com", "a..b@example.com", "asha", "a@b"]) assert.deepEqual(wrongFields({ email }), ["email"], email);
  // Nine typed characters are too few, although the topic in front makes the message longer.
  for (const message of ["", "         ", "123456789", "🍛".repeat(9)]) assert.deepEqual(wrongFields({ message }), ["message"], message);
  assert.deepEqual(wrongFields({ message: "1234567890" }), []);
  for (const field of ["name", "cafe_name", "message"] as const)
    assert.match(checkEnquiry("Demo", { ...visitor, [field]: "Fictional name \ud83c" }).wrong?.[field] ?? "", /cannot be saved/);
  assert.equal(checkEnquiry("Demo", { ...visitor, phone: "(080) 2222 3333" }).enquiry?.phone, "080 2222 3333");
  assert.deepEqual(["Invitation", "Demo", "Support", "Multi-outlet"].map((topic) => checkEnquiry(topic, visitor).enquiry?.topic), ["invitation", "demo", "support", "invitation"]);
});

test("only a lost reply is blamed on the connection", () => {
  assert.match(failureAdvice(), /connection/);
  assert.match(failureAdvice(429), /Wait a few minutes/);
  for (const status of [400, 403, 413, 429, 500, 502, 503]) assert.doesNotMatch(failureAdvice(status), /connection/, String(status));
  for (const status of [undefined, 400, 429, 503]) assert.match(failureAdvice(status), /^Your message was not saved\. [A-Z].*\.$/);
});

test("one writer shows every amount, with Indian commas", () => {
  for (const [paise, text] of [[0, "₹0"], [1, "₹0.01"], [100000, "₹1,000"], [12345600, "₹1,23,456"], [100000000, "₹10,00,000"], [12345, "₹123.45"], [50, "₹0.50"]] as const) {
    assert.equal(money(paise), text);
    assert.equal(formatPaise(paise), text);
  }
});

test("each screen keeps exactly the address values it uses through sign-in", () => {
  const token = "0123456789abcdef".repeat(2);
  const kept = [
    "/protected/owner?outlet=" + other + "&day=2026-12-20", "/protected/owner?day=2024-02-29", "/protected/owner?outlet=" + other,
    `/protected/transactions?sale=${id}&claim=${id}&customer=${id}`, "/admin?days=90", "/admin/businesses?state=active&review=needs_changes", `/admin/businesses/${id}`,
    `/founder?enquiry=${id}`, `/founder?view=businesses&business=${id}`, "/founder?view=activity",
    `/my?c=${id}&invite=${id}&focus=review`, `/my/link?c=${id}&invite=${id}&focus=join`, `/my/order?c=${id}&t=${token}`, `/my/rewards?c=${id}&tab=available`, `/my/history?c=${id}`, `/my/account?c=${id}`,
    "/onboarding?kind=owner", "/auth/mfa?next=" + encodeURIComponent(`/protected/owner?outlet=${other}&day=2026-12-20`),
  ];
  for (const path of kept) {
    assert.equal(authDestination(path, "/no"), path);
    assert.equal(authDestination(path + (path.includes("?") ? "&" : "?") + "admin=1&q=asha&__proto__=1", "/no"), path);
  }
  const dropped = ["day=2026-02-30", "day=2026-13-01", "day=2025-02-29", "day=20-12-2026", "day=2026-12-20T00:00", "day=today", "day=", "outlet=all", "outlet=1", `outlet=${other}%0a`, "sale=" + id, "next=%2Ffounder"];
  for (const query of dropped) assert.equal(authDestination("/protected/owner?" + query, "/no"), "/protected/owner", query);
  for (const path of ["/founder?view=enquiries", "/founder?enquiry=1", "/admin?days=31", "/onboarding?kind=admin", "/my/history?t=" + token, "/protected?day=2026-12-20"]) assert.equal(authDestination(path, "/no"), path.split("?")[0]);
});
