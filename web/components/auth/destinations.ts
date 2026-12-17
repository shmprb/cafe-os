export function authDestination(value: unknown, fallback: string) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  try {
    const url = new URL(value, "https://cafe.invalid");
    if (url.origin !== "https://cafe.invalid") return fallback;
    if (/^\/(?:protected|onboarding|my)(?:\/|$)/.test(url.pathname) || url.pathname === "/auth/update-password") {
      return url.pathname + url.search;
    }
  } catch {
    return fallback;
  }
  return fallback;
}
