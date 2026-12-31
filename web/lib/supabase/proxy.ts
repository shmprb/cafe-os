import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authDestination } from "@/components/auth/destinations";
import { portalNeedsSignIn, customerSite, founderDestination, founderSite, secureSite, sessionCookies, siteAddress } from "../site";
import { whoIs } from "./who";

const kept = ["cache-control", "expires", "pragma"];
/** Moves the sign-in cookies, and the rule that they are never cached, onto the answer that is really sent. */
function carry(from: NextResponse, to: NextResponse) {
  for (const cookie of from.cookies.getAll()) to.cookies.set(cookie);
  for (const name of kept) if (from.headers.has(name)) to.headers.set(name, from.headers.get(name)!);
  return to;
}

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const search = request.nextUrl.search;
  const currentPath = authDestination(path + search, "");
  const nextHeaders = () => {
    const headers = new Headers(request.headers);
    headers.set("x-cafe-path", currentPath || "/protected");
    return headers;
  };
  let response = NextResponse.next({ request: { headers: nextHeaders() } });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookieOptions: sessionCookies(founderSite(), secureSite(), customerSite()),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies, headers) {
        for (const { name, value } of cookies) request.cookies.set(name, value);
        response = carry(response, NextResponse.next({ request: { headers: nextHeaders() } }));
        for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
        // Without these a shared cache could keep one visitor's sign-in and hand it to the next.
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });
  const who = await whoIs(supabase);
  // A sign-in service that does not answer has not signed anyone out. The page and the database still check access.
  if (who === "unreachable") return response;
  const claims = who;

  const portal = /^\/my(?:\/|$)/.test(path);
  if (founderSite()) {
    if (path === "/sign-in" || claims?.aal === "aal2") return response;
    const login = new URL("/sign-in", siteAddress() ?? request.url);
    if (currentPath !== "/admin") login.searchParams.set("next", founderDestination(currentPath));
    return carry(response, NextResponse.redirect(login));
  }
  const gated = portalNeedsSignIn(path) || /^\/(?:protected|onboarding|auth\/mfa)(?:\/|$)/.test(path);
  if (!claims && gated) {
    const login = new URL("/auth/login", siteAddress() ?? request.url);
    const fallback = portal ? "/my" : /^\/onboarding(?:\/|$)/.test(path) ? "/onboarding" : "/protected";
    if (path === "/auth/mfa") {
      const nested = authDestination(request.nextUrl.searchParams.get("next"), fallback);
      if (nested !== fallback) login.searchParams.set("next", nested);
    } else {
      const destination = authDestination(path + search, fallback);
      if (destination !== fallback || path !== fallback) login.searchParams.set("next", destination);
    }
    return carry(response, NextResponse.redirect(login));
  }

  return response;
}
