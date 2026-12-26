import { MESSAGE_LIMIT, parseEnquiryInput } from "../../lib/validation/enquiry";
import { isStorable } from "../../lib/validation/typed";
import { LANDING_PLANS } from "./logic";

export const topics = ["Invitation", "Demo", ...LANDING_PLANS.map((plan) => plan.name), "Support"];
/** The saved topic has three values, so the message starts with the words the visitor chose. */
const opening = (topic: string) => `${topic} — `;

export const blank = { name: "", email: "", cafe_name: "", phone: "", message: "" };
export type Field = keyof typeof blank;

/** The most each field takes. The message leaves room for the longest topic. A phone number can be longer as typed than as saved. */
export const limits: Record<Field, number> = {
  name: 100, email: 254, cafe_name: 100, phone: 40,
  message: MESSAGE_LIMIT - Math.max(...topics.map((topic) => opening(topic).length)),
};

const advice: Record<Field, string> = {
  name: "Enter your name.",
  email: "Enter an email address, such as name@example.com.",
  cafe_name: "Enter a shorter name.",
  phone: "Enter the full phone number with its area code, or leave this empty.",
  message: "Write at least 10 characters.",
};

/** What will be sent, or what is wrong with each field. The server runs the same check on the same values. */
export function checkEnquiry(topic: string, values: typeof blank) {
  const checked = parseEnquiryInput({
    ...values,
    topic: topic === "Support" ? "support" : topic === "Demo" ? "demo" : "invitation",
    message: opening(topic) + values.message.trim(),
  });
  const wrong: Partial<Record<Field, string>> = {};
  for (const field of checked.ok ? [] : checked.wrong)
    if (field !== "topic") wrong[field] = isStorable(values[field]) ? advice[field] : "One character here cannot be saved. Type this again.";
  if (Array.from(values.message.trim()).length < 10) wrong.message = advice.message;
  return checked.ok && !wrong.message ? { enquiry: checked.value } : { wrong };
}

/** Why the message was not saved and what to do. There is no status when no reply arrived. */
export function failureAdvice(status?: number) {
  const next = status === undefined ? "Check your connection, then send it again."
    : status === 429 ? "Too many messages have arrived. Wait a few minutes, then send it again."
      : status >= 500 ? "The problem is at our end. Wait a few minutes, then send it again."
        : "Copy your message, reload this page, then send it again.";
  return "Your message was not saved. " + next;
}
