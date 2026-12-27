/*
 * How typed values are read. The forms and the server both read them here, so a
 * form never accepts what the server refuses. A reader returns null when it
 * cannot be sure what was meant.
 */

/** Digits of any script as 0 to 9, without the invisible marks that come along with copied text. */
export function plain(text: string) {
  return text.replace(/\p{Cf}/gu, "").replace(/\p{Nd}/gu, (digit) => {
    // Every script keeps its ten digits together, zero first.
    let place = 0;
    for (let code = digit.codePointAt(0)! - 1; /\p{Nd}/u.test(String.fromCodePoint(code)); code -= 1) place += 1;
    return String(place % 10);
  });
}

const letters = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("en-IN", { granularity: "grapheme" }) : null;

/** The start of the text, at most `max` characters as the database counts them. An emoji or an accented letter is kept whole or left out. */
export function limit(text: string, max: number) {
  let end = 0, count = 0;
  for (const character of text) {
    if (count === max) return text.slice(0, letters?.segment(text).containing(end)?.index ?? end);
    end += character.length;
    count += 1;
  }
  return text;
}

/** False for text the database cannot store: half an emoji, or the zero character. */
export const isStorable = (text: string) => !/[\0\p{Cs}]/u.test(text);

// The usual pattern from zod. Addresses it refuses, such as a..b@example.com, are nearly always typing mistakes.
const emailShape = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;

/** An email address in lower case. */
export function emailAddress(text: string) {
  const address = text.replace(/\p{Cf}/gu, "").trim().toLowerCase();
  return address.length <= 254 && emailShape.test(address) ? address : null;
}
export const isEmail = (text: string) => emailAddress(text) !== null;

/** An invitation, voucher or sign-in code without the spaces and hyphens it was grouped with. */
export const cleanCode = (text: string) => plain(text).replace(/[\s\p{Pd}]/gu, "");

/** `mobile` is the number without the country code. Its first group leaves out the 0 dialled inside the country. */
export const DIAL_COUNTRIES = [
  { dial: "+91", country: "India", digits: 10, mobile: /^0?([6-9]\d{9})$/ },
  { dial: "+1", country: "United States", digits: 10, mobile: /^([2-9]\d{2}[2-9]\d{6})$/ },
  { dial: "+44", country: "United Kingdom", digits: 10, mobile: /^0?(7\d{9})$/ },
  { dial: "+971", country: "United Arab Emirates", digits: 9, mobile: /^0?(5\d{8})$/ },
  { dial: "+61", country: "Australia", digits: 9, mobile: /^0?([45]\d{8})$/ },
  { dial: "+65", country: "Singapore", digits: 8, mobile: /^([89]\d{7})$/ },
] as const;
export type DialCode = (typeof DIAL_COUNTRIES)[number]["dial"];

/** A mobile number of that country as +919876543210, however it was written. */
export function phoneNumber(text: string, dial: DialCode = "+91") {
  const { mobile } = DIAL_COUNTRIES.find((country) => country.dial === dial)!;
  const typed = plain(text).replace(/[\s().\p{Pd}]/gu, "").replace(/^(?:＋|00)/, "+");
  const code = [dial, dial.slice(1)].find((start) => typed.startsWith(start));
  const found = mobile.exec(typed) ?? mobile.exec(typed.slice(code?.length));
  return found && dial + found[1];
}

/** A number to call back, landline or mobile, from any country. Keeps the spacing it was typed with. */
export function contactPhone(text: string) {
  const typed = plain(text).replace(/\p{Pd}/gu, "-").replace(/[\s().]+/g, " ").replace(/^ ?[+＋] ?/, "+").trim();
  return /^\+?[0-9][0-9 -]{6,18}[0-9]$/.test(typed) ? typed : null;
}

/** A whole number. Commas count only where Indian or Western grouping puts them, so 450,50 is refused. */
export function wholeNumber(text: string) {
  const typed = plain(text).trim();
  if (!/^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d?(?:,\d{2})*,\d{3})$/.test(typed)) return null;
  const value = Number(typed.replaceAll(",", ""));
  return Number.isSafeInteger(value) ? value : null;
}

/** The most one bill or price can be: ₹10,00,000. */
export const MOST_PAISE = 100_000_000;

/** An amount in rupees as whole paise, from 1 paisa to ₹10,00,000. Never rounds. */
export function paidPaise(text: string) {
  const typed = plain(text).trim().replace(/^(?:₹|₨|rs\.?|inr)\s*|\s*(?:₹|₨|rs\.?|inr|\/[=\p{Pd}])$/giu, "");
  const [, whole, fraction = ""] = /^([\d,]+)(?:\.(\d{0,2}))?$/.exec(typed) ?? [];
  const rupees = whole ? wholeNumber(whole) : null;
  if (rupees === null) return null;
  const amount = rupees * 100 + Number(fraction.padEnd(2, "0"));
  return amount >= 1 && amount <= MOST_PAISE ? amount : null;
}
