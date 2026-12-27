import { z } from "./zod";
import { contactPhone, emailAddress, isStorable, phoneNumber } from "./typed";

/** Typed text without the spaces around it. Add `min` and `max`: they count characters as the database does. */
export const words = z.string().trim().refine(isStorable);

/** Turns a reader from `typed.ts` into a schema: what it cannot read is refused, and what it can is stored in one form. */
const read = (reader: (text: string) => string | null) => z.string().transform((text, context) => {
  const value = reader(text);
  if (value !== null) return value;
  context.addIssue({ code: "custom", message: "Not readable" });
  return z.NEVER;
});

export const email = read(emailAddress);
export const indianMobile = read((text) => phoneNumber(text));
/** A number to call back, or nothing. */
export const optionalPhone = read((text) => text.trim() ? contactPhone(text) : "");
