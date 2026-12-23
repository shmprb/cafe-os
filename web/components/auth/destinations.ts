const allowed = /^\/(?:protected|onboarding|my)(?:\/|$)/;
const authPages = new Set(["/auth/update-password", "/auth/mfa"]);

function cleanDestination(value: unknown, depth: number): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\"))
    return null;
  if (Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return null;
  try {
    const url = new URL(value, "https://cafe.invalid");
    if (url.origin !== "https://cafe.invalid" || url.username || url.password) return null;
    if (url.pathname.includes("//") || /(?:^|\/)\.{1,2}(?:\/|$)/.test(url.pathname)) return null;
    if (/%2f|%5c/i.test(url.pathname)) return null;
    if (!allowed.test(url.pathname) && !authPages.has(url.pathname)) return null;
    const params = new URLSearchParams();
    const keys =
      url.pathname === "/protected/transactions"
        ? ["sale", "claim", "customer"]
        : url.pathname.startsWith("/my")
          ? ["c"]
          : [];
    for (const key of keys) {
      const id = url.searchParams.get(key);
      if (id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) params.set(key, id);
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
