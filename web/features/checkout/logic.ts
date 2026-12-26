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
  review?: ReviewReason;
};
export type ApprovalRef = { outlet: string; claim: string };
export type FailureKind = "access" | "quote" | "uncertain" | "rejected";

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

function statusOf(error: unknown) {
  if (!error || typeof error !== "object") return undefined;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599
    ? status
    : undefined;
}

function codeOf(error: unknown) {
  if (!error || typeof error !== "object") return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && /^[A-Za-z0-9_]{1,64}$/.test(code) ? code : undefined;
}

export function failureReference(error: unknown) {
  const status = statusOf(error);
  const code = codeOf(error);
  const reference: { status?: number; code?: string } = {};
  if (status !== undefined) reference.status = status;
  if (code !== undefined) reference.code = code;
  return reference;
}

export function failureKind(error: unknown): FailureKind {
  const status = statusOf(error);
  const code = codeOf(error);
  const message = error instanceof Error ? error.message : "";
  if (status === 401 || status === 403 || code === "42501") return "access";
  if (code === "QUOTE_CHANGED" || /rules have changed/i.test(message)) return "quote";
  if (status === undefined || status >= 500 || /^Connection interrupted\./i.test(message)) return "uncertain";
  return "rejected";
}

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
