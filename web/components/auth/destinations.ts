const allowed = /^\/(?:protected|onboarding|my)(?:\/|$)/;
const authPages = new Set(["/founder", "/auth/update-password", "/auth/mfa"]);
const adminPath = /^\/admin(?:\/businesses(?:\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?)?$/i;

type Check = (value: string) => boolean;
const id: Check = (value) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const oneOf = (...values: string[]): Check => (value) => values.includes(value);
const day: Check = (value) => {
  const date = /^\d{4}-\d\d-\d\d$/.test(value) ? new Date(value + "T00:00:00Z") : null;
  return Boolean(date && !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value));
};
const joining = { c: id, invite: id, focus: oneOf("feedback", "review", "join") };

/** The address values each screen opens with. Any other value is dropped, so a crafted link carries nothing else through sign-in. */
const kept: Record<string, Record<string, Check>> = {
  "/admin": { days: oneOf("7", "30", "90") },
  "/admin/businesses": { state: oneOf("active", "inactive"), review: oneOf("unsubmitted", "pending", "reviewed", "needs_changes") },
  "/founder": { view: oneOf("businesses", "activity"), enquiry: id, business: id },
  "/protected/owner": { outlet: id, day },
  "/protected/transactions": { sale: id, claim: id, customer: id },
  "/my": joining,
  "/my/link": joining,
  "/my/menu": { c: id },
  "/my/order": { c: id, t: (value) => /^[0-9a-f]{32}$/.test(value) },
  "/my/rewards": { c: id, tab: oneOf("available") },
  "/my/history": { c: id },
  "/my/account": { c: id },
  "/onboarding": { kind: oneOf("owner", "staff") },
};

function cleanDestination(value: unknown, depth: number): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\"))
    return null;
  if (Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return null;
  try {
    const url = new URL(value, "https://cafe.invalid");
    if (url.origin !== "https://cafe.invalid" || url.username || url.password) return null;
    if (url.pathname.includes("//") || /(?:^|\/)\.{1,2}(?:\/|$)/.test(url.pathname)) return null;
    if (/%2f|%5c/i.test(url.pathname)) return null;
    if (!allowed.test(url.pathname) && !authPages.has(url.pathname) && !adminPath.test(url.pathname)) return null;
    const params = new URLSearchParams();
    for (const [name, passes] of Object.entries(kept[url.pathname.replace(/\/$/, "")] ?? {})) {
      const given = url.searchParams.get(name);
      if (given && passes(given)) params.set(name, given);
    }
    const nested = url.pathname === "/auth/mfa" ? url.searchParams.getAll("next") : [];
    const next = nested.length === 1 && depth < 4 ? cleanDestination(nested[0], depth + 1) : null;
    if (next) params.set("next", next);
    const search = params.toString();
    return url.pathname + (search ? "?" + search : "");
  } catch {
    return null;
  }
}

export function authDestination(value: unknown, fallback: string) {
  return cleanDestination(value, 0) ?? fallback;
}

export function signUpDestination(destination: string) {
  try {
    const url = new URL(destination, "https://cafe.invalid");
    if (url.origin === "https://cafe.invalid" && url.pathname === "/onboarding" && url.searchParams.get("kind") === "staff")
      return "/auth/sign-up?kind=staff";
  } catch {
    // Fall through to the ordinary sign-up page.
  }
  return "/auth/sign-up";
}
