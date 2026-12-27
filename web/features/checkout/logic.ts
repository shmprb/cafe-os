import { ApiError, meaningOf, type ApiFailure, type Claim, type FailureMeaning } from "../../lib/api";

export type CheckoutRequest = {
  c: string;
  o: string;
  customer: string;
  version: string;
  amount: number;
  req: string;
  rule: string;
};
export type ReviewReason = "quote" | "absent";
export type CheckoutBill = Omit<CheckoutRequest, "version"> & {
  receipt_no: string;
  claim?: string;
  series?: string;
  business_day?: string;
  /** The orders this bill pays, and those that staff said are not on it. */
  orders?: string[];
  apart?: string[];
  review?: ReviewReason;
};
export type ApprovalRef = { outlet: string; claim: string };
/** What a failed call means for a sale: the shared meanings, and the one refusal a sale can go on from. */
export type FailureKind = FailureMeaning | "quote";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const APPROVAL_PREFIX = "cafe-os:approval:";

type StorageLike = {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

export function failureReference(error: unknown): ApiFailure {
  if (!(error instanceof ApiError)) return {};
  return { ...(error.status === undefined ? {} : { status: error.status }), ...(error.code === undefined ? {} : { code: error.code }) };
}

export function failureKind(error: unknown): FailureKind {
  return error instanceof ApiError && error.code === "QUOTE_CHANGED" ? "quote" : meaningOf(error);
}

/** A number of points in words: "1 point", "1,200 points". */
export function previewPoints(amountPaise: number, rate: number) {
  if (!Number.isInteger(amountPaise) || !Number.isInteger(rate) || amountPaise <= 0 || rate <= 0) return 0;
  return Math.floor((amountPaise * rate) / 10000);
}

export function confirmBillForCurrentRules(
  bill: CheckoutBill,
  currentRule: string,
  newRequestId: string,
): CheckoutBill {
  const rest = { ...bill };
  delete rest.review;
  if (bill.claim || bill.rule === currentRule) return { ...rest, rule: bill.rule, req: bill.req };
  return { ...rest, rule: currentRule, req: newRequestId };
}

export function claimScopeMatches(claim: { c: string; o: string }, scope: { cafe: string; outlet: string }) {
  return claim.c === scope.cafe && claim.o === scope.outlet;
}

export function terminalClaimMessage(status: string): { tone: "good" | "info"; text: string } | null {
  if (status === "completed") return { tone: "good", text: "This approved reward has been settled." };
  if (status === "released") return { tone: "info", text: "The owner released the points held for this reward." };
  if (status === "declined") return { tone: "info", text: "The customer declined this reward request. No points were used." };
  if (status === "expired") return { tone: "info", text: "This reward request expired before the customer answered. No points were used." };
  if (status === "cancelled") return { tone: "info", text: "This reward request was cancelled. No points were used." };
  return null;
}

export function approvalStorageKey(user: string, cafe: string, outlet: string) {
  return `${APPROVAL_PREFIX}${user}:${cafe}:${outlet}`;
}

export function saveApprovalReference(
  storage: StorageLike,
  user: string,
  cafe: string,
  outlet: string,
  claim: string,
) {
  if (!isUuid(user) || !isUuid(cafe) || !isUuid(outlet) || !isUuid(claim)) return false;
  try {
    storage.setItem(approvalStorageKey(user, cafe, outlet), claim);
    return true;
  } catch {
    return false;
  }
}

export function readApprovalReferences(storage: StorageLike, user: string, cafe: string): ApprovalRef[] {
  if (!isUuid(user) || !isUuid(cafe)) return [];
  const prefix = `${APPROVAL_PREFIX}${user}:${cafe}:`;
  const found: ApprovalRef[] = [];
  const keys: string[] = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    for (const key of keys) {
      const outlet = key.slice(prefix.length);
      const claim = storage.getItem(key);
      if (isUuid(outlet) && isUuid(claim)) found.push({ outlet, claim });
    }
  } catch {
    return [];
  }
  return found;
}

export function clearApprovalReference(storage: StorageLike, user: string, cafe: string, outlet: string) {
  if (!isUuid(user) || !isUuid(cafe) || !isUuid(outlet)) return;
  try {
    storage.removeItem(approvalStorageKey(user, cafe, outlet));
  } catch {
    // Storage may be unavailable in a locked-down browser.
  }
}

/**
 * The reward asked for earlier on this device that still has no receipt, or how the last one ended.
 * A request that is settled, never arrived, or belongs to a closed outlet is forgotten.
 */
export async function findOpenApproval(
  storage: StorageLike,
  user: string,
  cafe: string,
  outlets: string[],
  ask: (ref: ApprovalRef) => Promise<Claim | null>,
): Promise<{ open: Claim | null; ended: string }> {
  let ended = "";
  for (const ref of readApprovalReferences(storage, user, cafe)) {
    const claim = outlets.includes(ref.outlet) ? await ask(ref) : null;
    if (claim && !claimScopeMatches(claim, { cafe, outlet: ref.outlet })) continue;
    const end = claim && terminalClaimMessage(claim.status);
    if (claim && !end) return { open: claim, ended };
    clearApprovalReference(storage, user, cafe, ref.outlet);
    if (end) ended = end.text;
  }
  return { open: null, ended };
}

export function clearApprovalReferences(storage: StorageLike, user: string, cafe: string) {
  if (!isUuid(user) || !isUuid(cafe)) return;
  const prefix = `${APPROVAL_PREFIX}${user}:${cafe}:`;
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Storage may be unavailable in a locked-down browser.
  }
}

export function clearAllApprovalReferences(storage: StorageLike) {
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(APPROVAL_PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Storage may be unavailable in a locked-down browser.
  }
}
