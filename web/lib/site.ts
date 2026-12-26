import { authDestination } from "../components/auth/destinations";

// The server chooses the site at launch. A request cannot switch a public
// server into a founder server by supplying a different Host header.
export const founderHost = "founder.localhost";
export const founderCookies = { name: "mb-founder-session", sameSite: "lax" as const, path: "/" };

export function founderSite() {
  return process.env.CAFE_SITE === "founder";
}

export function founderDestination(input: unknown) {
  const path = authDestination(input, "/admin");
  return path === "/founder" || /^\/admin(?:[/?]|$)/.test(path) ? path : "/admin";
}

export function routeAllowed(path: string, founder: boolean) {
  const privateRoute = /^\/(admin|founder|sign-in|api\/admin)(?:\/|$)/.test(path);
  if (!founder) return !privateRoute;
  return privateRoute || path === "/" || path === "/api/cafe" || path === "/favicon.ico";
}

export function operationAllowed(op: string, founder: boolean) {
  return op.startsWith("cafe_founder_") === founder;
}
