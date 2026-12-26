const allowed = /^\/(?:protected|onboarding|my)(?:\/|$)/;
const authPages = new Set(["/founder", "/auth/update-password", "/auth/mfa"]);
const adminPath = /^\/admin(?:\/businesses(?:\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?)?$/i;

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
    if (url.pathname === "/admin") {
      const period=url.searchParams.get("days");
      if(period && ["7","30","90"].includes(period)) params.set("days",period);
    }
    if (url.pathname === "/admin/businesses") {
      const state=url.searchParams.get("state");
      const review=url.searchParams.get("review");
      if(state && ["active","inactive"].includes(state))params.set("state",state);
      if(review && ["unsubmitted","pending","reviewed","needs_changes"].includes(review))params.set("review",review);
    }
    const keys =
      url.pathname === "/protected/transactions"
        ? ["sale", "claim", "customer"]
        : url.pathname.startsWith("/my")
          ? url.pathname === "/my/order"
            ? ["c", "t"]
            : url.pathname === "/my" || url.pathname === "/my/link" ? ["c","invite","focus"] : ["c"]
          : [];
    for (const key of keys) {
      const id = url.searchParams.get(key);
      if (!id) continue;
      if (key === "focus") {
        if (["feedback","review","join"].includes(id)) params.set(key,id);
        continue;
      }
      if (key === "t" ? /^[0-9a-f]{32}$/.test(id) : /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
        params.set(key, id);
    }
    if (url.pathname === "/my/rewards" && url.searchParams.get("tab") === "available")
      params.set("tab", "available");
    const kind = url.searchParams.get("kind");
    if (url.pathname === "/onboarding" && (kind === "owner" || kind === "staff")) params.set("kind", kind);
    if (url.pathname === "/auth/mfa" && url.searchParams.getAll("next").length === 1)
      params.set("next", url.searchParams.get("next")!);
    if (params.has("next")) {
      const nested = params.getAll("next");
      params.delete("next");
      if (nested.length === 1 && depth < 4) {
        const safeNested = cleanDestination(nested[0], depth + 1);
        if (safeNested) params.set("next", safeNested);
      }
    }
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
