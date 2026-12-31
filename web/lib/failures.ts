/** What a person is told when the database says no, keyed by what the database raised. */
export const refusals: Record<string, string> = {
  "This café is unavailable for enrolment.": "This restaurant is unavailable for enrolment.",
  CUSTOMER_JOIN_UNAVAILABLE: "Check the email and mobile number you registered with. If they match, contact the restaurant to recover your account.",
  QUOTE_CHANGED: "The rules changed. Review the purchase again before saving.",
  DUPLICATE_RECEIPT: "This receipt has already been recorded. Check Transactions before continuing.",
  REQUEST_CONFLICT: "This submission was already used with different details.",
  // Only a page opened before an update still sends a new record without its id.
  "A submission ID is required.": "This page is out of date, and nothing was saved. Refresh it, then try again.",
  CHECK_ORDERS: "Nothing was saved yet. This customer has an order here that may be on this bill. Answer the question about it, then save again.",
  CHECK_BILLS: "Nothing was saved yet. A bill for this customer was entered in Checkout around the same time. Say whether it is for this order.",
  INSUFFICIENT_POINTS: "There are not enough available points.",
  MINIMUM_SPEND_NOT_MET: "The eligible subtotal is below the minimum spend.",
  APPROVAL_REQUIRED: "Customer approval is required for this reward.",
  "This submission was already used with different sale details.": "This submission was already used with different details.",
  "This receipt has already been recorded at this outlet.": "This receipt has already been recorded. Check Transactions before continuing.",
  "This sale has already been reversed.": "This sale has already been reversed.",
  "Approval unavailable.": "This reward request is no longer open.",
  "A reward is already awaiting settlement.": "This customer already has an approved reward. Finish that one first.",
  "Check the customer and settle pending rewards first.": "This customer has an approved reward. Finish it in Recovery first.",
  "Settle approved rewards before disabling the outlet.": "This outlet has approved rewards without a receipt. Finish or release them in Recovery, then close the outlet.",
  "Settle the approved reward before leaving.": "A reward you approved is still open. Ask the restaurant to finish or cancel it, then try again.",
  "These points have been used or reserved. No changes were made.": "These points have already been used or are held for a reward. Nothing was changed.",
  "Check the printed date and till series.": "Check the date and the receipt series printed on the bill.",
  "This sale is unavailable to this café.": "This sale was not found.",
  "Link the customer portal before spending points.": "This customer has not linked their account yet. They can scan the restaurant’s QR code and verify their email.",
  "This invitation is unavailable for your email.": "This code does not match your email address, or it has expired. Ask staff for a new one.",
  "This invitation is unavailable for your account.": "This invitation does not match the email address you signed in with, or it has expired.",
  "This account already belongs to a café.": "This account already belongs to a restaurant.",
  "The café has reached its hourly invitation limit.": "Your restaurant has sent the most invitations allowed in an hour. Try again later.",
  "Enter a café name and an outlet name, each up to 100 characters.": "Enter a restaurant name and an outlet name, each up to 100 characters.",
  "Local simulation is not enabled for this business.": "Simulated purchases are off for this restaurant.",
  "Link a verified customer account first.": "This account is not linked to the restaurant. Scan the restaurant’s QR code to join.",
  "Access to this café or outlet is unavailable.": "You cannot use this outlet any more. Ask the owner to check your access.",
  "You do not have access to this café or outlet.": "You cannot use this outlet any more. Ask the owner to check your access.",
};

// The database shares one error class between "not allowed" and "no longer signed in". They need different answers.
const signInOver = new Set(["Sign in with a confirmed email address.", "Sign in again with your confirmed email."]);

// Names two records cannot share, by the database rule that keeps them apart.
const clashes: Record<string, string> = {
  outlets_organisation_id_name_key: "An outlet with this name already exists.",
  customer_portal_links_organisation_id_user_id_key: "Your account is already linked to this restaurant.",
  customer_portal_links_pkey: "These points are already linked to another account. Ask the restaurant for help.",
};

type Raised = { code?: string | null; message?: string | null };
export type Told = { status: 401 | 403 | 409 | 503; code: string; error: string };

/**
 * Sorts a failed database call by what is certain. A refusal is final and saved nothing. A fault inside
 * the database was rolled back, so it saved nothing either. No answer, or a connection that broke, is
 * the only case where the change may have been saved, and it must never be reported as a refusal.
 */
export function explain({ code, message }: Raised): Told {
  const state = code ?? "";
  const raised = message ?? "";
  if (raised === "MFA_REQUIRED") return { status: 403, code: "MFA_REQUIRED", error: "Verify your two-step sign-in to continue." };
  if (/^PGRST30[1-3]$/.test(state) || (state === "42501" && signInOver.has(raised))) return { status: 401, code: "SESSION_ENDED", error: "Your session ended. Sign in again." };
  const named = Object.hasOwn(refusals, raised) ? refusals[raised] : undefined;
  if (state === "42501") return { status: 403, code: "42501", error: named ?? "You no longer have access. Ask the owner to check your account." };
  if (named) return { status: 409, code: /^[A-Z_]{3,64}$/.test(raised) ? raised : state, error: named };
  if (state === "P0001") return { status: 409, code: state, error: raised };
  if (state === "23505") {
    const rule = /^duplicate key value violates unique constraint "([a-z0-9_]+)"$/.exec(raised)?.[1] ?? "";
    return { status: 409, code: state, error: Object.hasOwn(clashes, rule) ? clashes[rule] : "This clashes with something already saved. Refresh the page and check." };
  }
  if (/^2[23][0-9A-Z]{3}$/.test(state)) return { status: 409, code: state, error: "Unable to complete this request. Check the details and try again." };
  const answered = /^PGRST\d+$/.test(state) || (/^[0-9A-Z]{5}$/.test(state) && !/^(?:08|57P|40003)/.test(state));
  return answered
    ? { status: 503, code: "NOT_SAVED", error: "That did not work, and nothing was changed. Try again in a moment." }
    : { status: 503, code: "OUTCOME_UNKNOWN", error: "We do not know yet whether this was saved. Check before trying again." };
}
