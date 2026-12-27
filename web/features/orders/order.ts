import { pointsText } from "@/components/loyalty/format";
import { meaningOf, type CafeOrder } from "@/lib/api";

/** `points` says what became of the points of a paid order. `earned` counts only those that still stand. */
export type Order = CafeOrder & { points?: "none" | "added" | "reversed" | "moved" };

const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const clock = (at: string | number) => time.format(new Date(at));

export const itemCount = (value: number) => `${value} ${value === 1 ? "item" : "items"}`;

/** What became of the points of this order, or nothing when there is nothing to tell. */
export function pointsNews(order: Order) {
  if (order.points === "reversed") return "Points taken back";
  if (order.points === "moved") return "Points moved to another customer";
  // Several orders can be on one bill, and each of them shows what the whole bill earned.
  if (order.bill) return order.earned > 0 ? `${pointsText(order.earned)} for bill ${order.bill}` : `Paid on bill ${order.bill}`;
  return order.earned > 0 ? `${pointsText(order.earned)} added` : "";
}

/** The list with this order as the server last returned it, in its place, or on top when it is new. */
export function withOrder(orders: Order[], order: Order) {
  return orders.some(({ id }) => id === order.id) ? orders.map((entry) => (entry.id === order.id ? order : entry)) : [order, ...orders];
}

/**
 * What to say when something asked for did not go through. `unsure` is for a lost reply.
 * Nothing when the sign-in has ended, because the frame around the page says that.
 */
export function problemText(failure: unknown, unsure: string) {
  const meaning = meaningOf(failure);
  if (meaning === "signed_out" || meaning === "two_step") return "";
  return meaning !== "unknown" && failure instanceof Error ? failure.message : unsure;
}
