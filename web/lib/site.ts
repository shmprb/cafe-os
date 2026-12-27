import { authDestination } from "../components/auth/destinations";

// The server chooses the site at launch. A request cannot switch a public
// server into a founder server by supplying a different Host header.
export const founderHost = "founder.localhost";
/** One rule for every sign-in cookie, in the browser and on the server. An HTTPS site never sends one over plain HTTP. */
export function sessionCookies(founder: boolean, secure: boolean) {
  return { ...(founder && { name: "mb-founder-session" }), sameSite: "lax" as const, path: "/", secure };
}

export function founderSite() {
  return process.env.CAFE_SITE === "founder";
}

export function founderDestination(input: unknown) {
  const path = authDestination(input, "/admin");
  return path === "/founder" || /^\/admin(?:[/?]|$)/.test(path) ? path : "/admin";
}

// The names Next.js gives the icon files in the app folder.
const siteIcon = /^\/(?:favicon|icon|apple-icon)\d*(?:\.(?:ico|svg|png|jpe?g))?$/;

export function routeAllowed(path: string, founder: boolean) {
  const privateRoute = /^\/(admin|founder|sign-in|api\/admin)(?:\/|$)/.test(path);
  if (!founder) return !privateRoute;
  return privateRoute || path === "/" || path === "/api/cafe" || siteIcon.test(path);
}

export function operationAllowed(op: string, founder: boolean) {
  return op.startsWith("cafe_founder_") === founder;
}

/**
 * The one address this site is set up for, however it was written, or null when none is set, as in
 * local development. A value that is not an address is a mistake and must never pass for "not set".
 */
export function siteAddress(value = process.env.CAFE_ORIGIN) {
  if (!value?.trim()) return null;
  const address = URL.canParse(value.trim()) ? new URL(value.trim()) : null;
  if (!address?.hostname || !/^https?:$/.test(address.protocol)) throw new Error("CAFE_ORIGIN must be a full web address, such as https://app.your-name.com.");
  return address.origin;
}

export function secureSite() {
  return siteAddress()?.startsWith("https:") ?? false;
}

/**
 * The address the outside world can reach, or null when there is none. Only a named HTTPS address
 * counts, so a local, test or numbered one is never handed to browsers or link previews.
 */
export function publicAddress(value = process.env.CAFE_ORIGIN) {
  const address = siteAddress(value);
  if (!address) return null;
  const { protocol, hostname, port, origin } = new URL(address);
  const reserved = /(?:^|\.)(?:localhost|local|internal|test|example|example\.(?:com|net|org)|invalid|home\.arpa)$/;
  const named = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z](?:[a-z0-9-]*[a-z0-9])$/;
  return protocol === "https:" && !port && named.test(hostname) && !reserved.test(hostname) ? origin : null;
}

/**
 * The address search engines may list. CAFE_LISTED names the one site to list, so a staging copy
 * made with the same settings but its own address stays unlisted.
 */
export function listedAddress() {
  const address = publicAddress();
  return address && address === siteAddress(process.env.CAFE_LISTED ?? "") ? address : null;
}

/** Where a visit to any other address belongs, or null when it is already at the right one. */
export function rightAddress(host: string | null, { pathname, search }: { pathname: string; search: string }) {
  const address = siteAddress();
  if (!address || host?.toLowerCase() === new URL(address).host) return null;
  const home = new URL(address);
  // Set as parts, never joined as text: a path such as "//other.site" must stay a path.
  home.pathname = pathname;
  home.search = search;
  return home;
}
