import { money, pointsText } from "@/components/loyalty/format";

export type AuditEvent = { id: string; action: string; at: string; actor: string; outlet: string | null; subject: string; details: Record<string, unknown> | null };
type Details = Record<string, unknown>;

const text = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value) : "";
const order = (details: Details) => "order " + text(details.order_number);
export const pretty = (label: string) => label.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());

/** What happened, worded to follow the person's name. */
const actions: Record<string, string | ((details: Details) => string)> = {
  loyalty_sale_recorded: (d) => d.previous ? "saved a corrected receipt" : d.claim ? "saved a receipt with a reward" : "saved a receipt",
  loyalty_sale_reversed: "reversed a receipt",
  customer_corrected: "corrected the customer on a receipt",
  customer_registered: "added a customer",
  customer_export: "downloaded a customer’s data",
  portal_invited: "created a one-time code for a customer",
  portal_recovery_reviewed: "checked a customer before account recovery",
  portal_linked: "linked an online account to their points",
  reward_requested: "asked a customer to approve a reward",
  reward_approved: "approved a reward",
  reward_declined: "declined a reward",
  reward_cancelled: "cancelled a reward request",
  reward_released: "released held points",
  reward_save: "saved a reward",
  reward_pause: "paused a reward",
  reward_resume: "resumed a reward",
  reward_activate: "turned loyalty on",
  // The first workspaces stored the rate under its column name.
  earn_rate_changed: (d) => {
    const rate = d.rate ?? d.points_per_hundred;
    return typeof rate === "number" ? `set the earn rate to ${pointsText(rate)} for every ₹100` : "changed the earn rate";
  },
  menu_saved: (d) => `saved ${text(d.name)} on the menu${typeof d.price === "number" ? " at " + money(d.price) : ""}`,
  menu_pause: "paused a menu item",
  menu_resume: "put a menu item back on the menu",
  table_added: (d) => `added ${text(d.label) || "a table"}`,
  table_edit: (d) => `renamed a table to ${text(d.label)}`,
  table_pause: "paused a table",
  table_resume: "resumed a table",
  order_placed: (d) => `placed ${order(d)}${d.channel === "qr" ? " from a table QR" : ""}`,
  order_preparing: (d) => `started preparing ${order(d)}`,
  order_ready: (d) => `marked ${order(d)} as ready`,
  order_served: (d) => `marked ${order(d)} as served`,
  order_paid: (d) => `marked ${order(d)} as paid${d.bill ? ` on bill ${text(d.bill)}` : ""}${typeof d.earned === "number" ? `, adding ${pointsText(d.earned)}` : ""}`,
  order_cancelled: (d) => `cancelled ${order(d)}`,
  staff_invited: "invited someone to the team",
  staff_joined: "joined the team",
  staff_revoked: "revoked a team member’s access",
  assign: "changed a team member’s outlets",
  cancel_invite: "cancelled an invitation",
  add_outlet: "added an outlet",
  edit_outlet: "changed an outlet",
  workspace_opened: "opened this workspace",
  privacy_access: "asked for a copy of their data",
  privacy_correction: "asked for their data to be corrected",
  privacy_erasure: "asked for their data to be erased",
  privacy_withdraw: "left the loyalty programme",
  privacy_resolved: "closed a privacy request",
  marketing_brand: "changed the loyalty card settings",
  marketing_channels: "changed the message channels",
  marketing_create: "created a campaign",
  marketing_pause: "paused a campaign",
  marketing_resume: "resumed a campaign",
  marketing_redeem: "redeemed a voucher",
};

/** Only the customer can do these, so the log can say so. */
const customerOnly = new Set(["reward_approved", "reward_declined", "portal_linked", "privacy_access", "privacy_correction", "privacy_erasure", "privacy_withdraw"]);

export function describe(event: AuditEvent) {
  const details = event.details ?? {};
  const known = actions[event.action];
  const reason = text(details.reason);
  const byCustomer = customerOnly.has(event.action) || details.channel === "qr";
  return {
    actor: event.actor === "Customer or former member" ? byCustomer ? "A customer" : "A customer or former team member" : event.actor,
    did: typeof known === "function" ? known(details) : known ?? `recorded “${pretty(event.action)}”`,
    reason: reason === "rate_changed" ? "The earn rate changed" : reason,
  };
}

export function detailRows(event: AuditEvent): [string, string][] {
  return Object.entries(event.details ?? {}).filter(([name, value]) => name !== "reason" && value !== null && value !== "").map(([name, value]) =>
    [pretty(name), name === "price" && typeof value === "number" ? money(value) : typeof value === "string" ? value : JSON.stringify(value)]);
}
