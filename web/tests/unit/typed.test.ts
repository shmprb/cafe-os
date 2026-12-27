import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { digits } from "../../components/auth/use-field";
import { money } from "../../components/loyalty/format";
import { operation } from "../../lib/validation/operations";
import { cleanCode, contactPhone, emailAddress, isEmail, isStorable, limit, paidPaise, phoneNumber, plain, wholeNumber } from "../../lib/validation/typed";

// The same "random" values on every run, so a failure can be repeated.
let seed = 20261226;
const random = (below: number) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * below);
};
const pick = <T>(from: readonly T[]) => from[random(from.length)];
const id = "00000000-0000-4000-8000-000000000001";
const zeros = { Hindi: 0x966, Bengali: 0x9e6, Gujarati: 0xae6, Tamil: 0xbe6, Kannada: 0xce6, Arabic: 0x660, Urdu: 0x6f0, wide: 0xff10, bold: 0x1d7ce, sans: 0x1d7e2 };
const inScript = (text: string, zero: number) => text.replace(/\d/g, (digit) => String.fromCodePoint(zero + Number(digit)));

test("digits of every script read as 0 to 9 and invisible marks disappear", () => {
  for (const [script, zero] of Object.entries(zeros)) assert.equal(plain(inScript("0123456789", zero)), "0123456789", script);
  for (let code = 0; code < 0x110000; code += 1) {
    const character = String.fromCodePoint(code);
    if (/\p{Nd}/u.test(character)) assert.match(plain(character), /^[0-9]$/);
  }
  assert.equal(plain("\u202a+91\u200b 98765\ufeff\u202c"), "+91 98765");
  assert.equal(plain("10² ½ ①"), "10² ½ ①");
});

test("an Indian mobile reads the same however it is written", () => {
  const written = (n: string): string[] => {
    const [a, b] = [n.slice(0, 5), n.slice(5)];
    const plainForms = [
      n, `0${n}`, `91${n}`, `+91${n}`, `0091${n}`, `${a} ${b}`, `${a}-${b}`, `${a}.${b}`, `0${a} ${b}`, `+91 ${a} ${b}`, `+91-${a}-${b}`,
      `(+91) ${a} ${b}`, `+91 (0) ${a} ${b}`, `+91 0${n}`, `+91.${a}.${b}`, `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}`, `(${n.slice(0, 3)}) ${n.slice(3, 6)} ${n.slice(6)}`,
      `  ${n}\n`, `\t+91\u00a0${a}\u00a0${b}`, `+91\u2011${a}\u2011${b}`, `+91 ${a} – ${b}`, `+91\u202f${a}\u2009${b}`, `\u202a+91 ${a} ${b}\u202c`, `\u200e${n}\u200f`, `\u2066+91${n}\u2069`, `＋91${n}`,
    ];
    return [...plainForms, ...Object.values(zeros).flatMap((zero) => [inScript(n, zero), inScript(`+91 ${a} ${b}`, zero)])];
  };
  for (let run = 0; run < 400; run += 1) {
    const n = pick(["6", "7", "8", "9"]) + Array.from({ length: 9 }, () => random(10)).join("");
    for (const form of written(n)) assert.equal(phoneNumber(form), `+91${n}`, JSON.stringify(form));
    assert.equal(phoneNumber(phoneNumber(n)!), `+91${n}`);
  }
  // A number that itself starts with 91 is not a country code.
  assert.equal(phoneNumber("9198765432"), "+919198765432");
  assert.equal(phoneNumber("919198765432"), "+919198765432");
});

test("anything that is not one Indian mobile is refused", () => {
  for (const text of ["", " ", "0", "1234567890", "0000000000", "5876543210", "987654321", "98765432101", "+1 2025550123", "+44 7700 900123", "+9876543210", "+91 1234567890", "00 98765 43210",
    "+91 +91 98765 43210", "98765x43210", "98765 43210 / 98765 43211", "98765,43210", "९८७६५", "-", "+", "+91", "98765 4321O"])
    assert.equal(phoneNumber(text), null, JSON.stringify(text));
});

test("other countries keep their own length and leading digits", () => {
  const cases = [
    ["+1", "(202) 555-0123", "+12025550123"], ["+1", "1 202 555 0123", "+12025550123"], ["+44", "07700 900123", "+447700900123"], ["+44", "+44 (0)7700 900123", "+447700900123"],
    ["+971", "050 123 4567", "+971501234567"], ["+61", "0412 345 678", "+61412345678"], ["+65", "9123 4567", "+6591234567"], ["+65", "+65 8123 4567", "+6581234567"],
    ["+44", "98765 43210", null], ["+1", "0202 555 0123", null], ["+65", "09123 4567", null], ["+91", "+65 9123 4567", null], ["+44", "+91 98765 43210", null],
  ] as const;
  for (const [dial, text, expected] of cases) assert.equal(phoneNumber(text, dial), expected, `${dial} ${text}`);
});

test("a number to call back can be a landline, in brackets or from abroad", () => {
  const cases = { "(080) 2222 3333": "080 2222 3333", "98765.43210": "98765 43210", " +91 90000 00001 ": "+91 90000 00001", "(+91) (0)98765 – 43210": "+91 0 98765 - 43210", "+ 44 20 7946 0018": "+44 20 7946 0018", "०८० २२२२ ३३३३": "080 2222 3333", "022-2345678": "022-2345678" };
  for (const [text, expected] of Object.entries(cases)) {
    assert.equal(contactPhone(text), expected, text);
    assert.equal(contactPhone(expected), expected);
    assert.match(expected, /^[+]?[0-9][0-9 -]{6,18}[0-9]$/, "the database's own rule");
  }
  for (const text of ["", "12345", "abc", "080 2222 3333 ext 4", "+", "1".repeat(21), "080/2222 3333"]) assert.equal(contactPhone(text), null, text);
});

test("amounts survive every way a till or a person writes them", () => {
  const hindi = new Intl.NumberFormat("hi-IN-u-nu-deva", { minimumFractionDigits: 2 });
  for (let run = 0; run < 20000; run += 1) {
    const paise = 1 + random(run % 2 ? 100_000_000 : 200_000);
    const bare = `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
    const indian = (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 });
    for (const text of [bare, indian, (paise / 100).toLocaleString("en-US", { minimumFractionDigits: 2 }), money(paise), hindi.format(paise / 100), `₹ ${indian}`, `₹\u00a0${indian}`, `Rs. ${indian}`, `INR ${bare}`, `${bare}/-`, `\u200e₹${indian}\u200f `])
      assert.equal(paidPaise(text), paise, JSON.stringify(text));
  }
  const cases = { "1250.50": 125050, "1,250.50": 125050, "1,25,000": 12500000, "₹1250.50": 125050, "१२५०": 125000, "450/-": 45000, "450 /-": 45000, "Rs 450": 45000, "rs.450": 45000, "450 Rs.": 45000, "1250.": 125000, "1250.5": 125050, "0.01": 1, "00012": 1200, "10,00,000": 100000000, "1,000,000.00": 100000000 };
  for (const [text, paise] of Object.entries(cases)) assert.equal(paidPaise(text), paise, text);
});

test("an amount that could mean two things is refused, never guessed", () => {
  for (const text of ["450,50", "1,2,3", "1250,50", "12,50", "1,25,00", "1,,250", ",250", "1,250,", "1.250,50", "0,050", "1 250", "1,00,00,00", "1.005", "1e4", "-5", "+5", "(450)", "10²", "½", "4O0", "₹", "", ".", ".5", "1.2.3", "0", "0.00", "10,00,000.01", "10000001", "9".repeat(400), "NaN", "Infinity", "0x10", "$45", "450 only"])
    assert.equal(paidPaise(text), null, JSON.stringify(text));

  // Whatever is typed, a reading is only given when removing properly placed commas leaves the same number.
  let read = 0;
  for (let run = 0; run < 200000; run += 1) {
    const text = Array.from({ length: 1 + random(9) }, () => pick([..."00123456789", ",", ",", "."])).join("");
    const paise = paidPaise(text);
    if (paise === null) continue;
    read += 1;
    const [whole, fraction = ""] = text.split(".");
    assert.equal(BigInt(paise), BigInt(whole.replaceAll(",", "")) * BigInt(100) + BigInt(fraction.padEnd(2, "0")), text);
    if (whole.includes(",")) assert.ok(["en-IN", "en-US"].some((locale) => Number(whole.replaceAll(",", "")).toLocaleString(locale) === whole), text);
  }
  assert.ok(read > 20000, `only ${read} readable`);
});

test("whole numbers refuse decimals instead of dropping the point", () => {
  for (const [text, value] of [["12", 12], [" 7 ", 7], ["०७", 7], ["1,00,000", 100000], ["100,000", 100000], ["0", 0]] as const) assert.equal(wholeNumber(text), value);
  for (const text of ["12.5", "12.0", "1st", "-1", "", " ", "1 2", "12,5", "9".repeat(17)]) assert.equal(wholeNumber(text), null, text);
});

test("a length limit counts as the database does and never splits a character", () => {
  const family = "👨‍👩‍👧‍👦", flag = "🇮🇳", accent = "e\u0301", hindi = "क्षि";
  const count = (text: string) => Array.from(text).length;
  for (const max of [6, 30, 100, 240]) {
    for (const letter of ["a", "क", "🍛", "𝒳"]) for (const [length, kept] of [[max - 1, max - 1], [max, max], [max + 1, max]])
      assert.equal(limit(letter.repeat(length), max), letter.repeat(kept));
    for (const whole of [family, flag, accent, hindi]) for (let before = Math.max(0, max - count(whole) - 1); before <= max; before += 1) {
      const start = "a".repeat(before);
      assert.equal(limit(start + whole + "z", max), before + count(whole) < max ? start + whole + "z" : before + count(whole) === max ? start + whole : start, JSON.stringify([max, before, whole]));
    }
  }
  assert.equal(limit("", 0), "");
  assert.equal(limit("abc", 0), "");

  const pieces = ["a", " ", "\n", "é", accent, family, flag, hindi, "🍛", "👍🏽", "\u200b", "ா", "ಕ್ಷ"];
  for (let run = 0; run < 5000; run += 1) {
    const text = Array.from({ length: random(40) }, () => pick(pieces)).join(""), max = random(50);
    const kept = limit(text, max);
    assert.ok(text.startsWith(kept) && isStorable(kept) && count(kept) <= max);
    assert.equal(limit(kept, max), kept);
    assert.equal(kept === text, count(text) <= max);
  }
});

test("half an emoji and the zero character are refused by the server, wherever text is accepted", () => {
  for (const bad of ["\ud83c", "ok \udf5b", "a\0b"]) {
    assert.equal(isStorable(bad), false);
    assert.equal(operation({ op: "cafe_directory", params: { c: id, search: bad, page_no: 0 } }), null);
    assert.equal(operation({ op: "cafe_menu_manage", params: { c: id, op: "save", item_name: "Dal", description: bad, category: "Mains", price: 100 } }), null);
    assert.equal(operation({ op: "cafe_club", params: { c: id, action: "feedback", payload: { stars: 5, note: bad } } }), null);
  }
  for (const good of ["🍛", "नमस्ते", "a\nb", ""]) assert.equal(isStorable(good), true);
});

test("the form and the server agree on every email address", () => {
  const server = (text: string) => {
    const sent = operation({ op: "cafe_invite_staff", params: { p_cafe: id, p_outlet: id, p_email: text } });
    return sent ? (sent.params as { p_email: string }).p_email : null;
  };
  const cases: Record<string, string | null> = {
    "asha@example.com": "asha@example.com", "  Asha@Example.COM ": "asha@example.com", "asha@example.com\u200b": "asha@example.com", "o'brien+till@mail.example.co.in": "o'brien+till@mail.example.co.in",
    "": null, asha: null, "asha@": null, "asha@example": null, "a..b@example.com": null, "asha@example.com.": null, "asha @example.com": null, "asha@@example.com": null, "asha@exa mple.com": null, "<asha@example.com>": null,
    [`${"a".repeat(242)}@example.com`]: `${"a".repeat(242)}@example.com`, [`${"a".repeat(243)}@example.com`]: null,
  };
  for (const [text, expected] of Object.entries(cases)) {
    assert.equal(emailAddress(text), expected, text);
    assert.equal(server(text), expected, text);
  }
  for (let run = 0; run < 20000; run += 1) {
    const text = Array.from({ length: 3 + random(12) }, () => pick([..."abZ9._-+'&@@.", " ", "é", "\u200b"])).join("") + pick(["", ".com", "@example.com", "."]);
    assert.equal(server(text) !== null, isEmail(text), JSON.stringify(text));
    if (!text.includes("\u200b")) assert.equal(isEmail(text), z.email().safeParse(text.trim()).success, JSON.stringify(text));
  }
});

test("codes keep every character and lose only the grouping", () => {
  assert.equal(limit(cleanCode("A1B2 C3D4 E5F6"), 12), "A1B2C3D4E5F6");
  assert.equal(limit(cleanCode(" a1b2-c3d4–e5f6\n"), 12), "a1b2c3d4e5f6");
  assert.equal(cleanCode("१२३ ४५६"), "123456");
  assert.equal(cleanCode("G1B2"), "G1B2");
  assert.equal(digits("123 456"), "123456");
  assert.equal(digits("१२३-४५६"), "123456");
  const long = "0123456789abcdef".repeat(4);
  for (const typed of [long, long.toUpperCase(), long.replace(/(.{8})/g, "$1 "), ` ${long.replace(/(.{4})/g, "$1-")}`]) {
    if (/-$/.test(typed)) assert.equal(cleanCode(typed), long);
    assert.deepEqual(operation({ op: "cafe_accept_invite", params: { p_code: typed } }), { op: "cafe_accept_invite", params: { p_code: long } });
  }
  assert.equal(operation({ op: "cafe_accept_invite", params: { p_code: long.slice(1) } }), null);
  assert.ok(operation({ op: "cafe_marketing", params: { c: id, action: "redeem", payload: { code: "A1B2-C3D4-E5F6" } } }));
  assert.equal(operation({ op: "cafe_marketing", params: { c: id, action: "redeem", payload: { code: "A1B2-C3D4-E5" } } }), null);
});
