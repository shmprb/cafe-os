import { contactPhone, emailAddress, isStorable } from "./typed";

/** The most characters a message can have, as the database counts them. */
export const MESSAGE_LIMIT = 1500;

const text = (min: number, max: number) => (typed: string) => {
  const value = typed.trim(), length = Array.from(value).length;
  return isStorable(value) && length >= min && length <= max ? value : null;
};
// The public page carries these rules, so they are written without the schema library, which is many times its size.
const readers = {
  name: text(1, 100),
  email: emailAddress,
  cafe_name: text(0, 100),
  phone: (typed: string) => typed.trim() ? contactPhone(typed) : "",
  message: text(5, MESSAGE_LIMIT),
  topic: (typed: string) => ["invitation", "demo", "support"].includes(typed) ? typed : null,
};
export type EnquiryField = keyof typeof readers;
const optional: EnquiryField[] = ["cafe_name", "phone"];

/** The public form checks what it is about to send with this, and the server checks it again. `wrong` names the refused fields. */
export function parseEnquiryInput(input: unknown) {
  const given = Object(input) as Record<string, unknown>;
  const value = {} as Record<EnquiryField, string>, wrong: EnquiryField[] = [];
  for (const field of Object.keys(readers) as EnquiryField[]) {
    const typed = given[field] === undefined && optional.includes(field) ? "" : given[field];
    const read = typeof typed === "string" ? readers[field](typed) : null;
    if (read === null) wrong.push(field);
    else value[field] = read;
  }
  const known = Object.keys(given).every((key) => Object.hasOwn(readers, key));
  return known && !wrong.length ? { ok: true as const, value } : { ok: false as const, wrong };
}
