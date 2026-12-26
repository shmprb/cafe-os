import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authDestination } from "@/components/auth/destinations";
import { founderCookies, founderSite, founderDestination } from "../site";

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
    cookieOptions: founderSite() ? founderCookies : undefined,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies) {
        for (const { name, value } of cookies) request.cookies.set(name, value);
        response = NextResponse.next({ request: { headers: nextHeaders() } });
        for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  const portal = /^\/my(?:\/|$)/.test(path);
  if (founderSite()) {
    if (path === "/sign-in" || claims?.aal === "aal2") return response;
    const login = new URL("/sign-in", process.env.CAFE_ORIGIN);
    if (currentPath !== "/admin") login.searchParams.set("next", founderDestination(currentPath));
    const redirected = NextResponse.redirect(login);
    for (const cookie of response.cookies.getAll()) redirected.cookies.set(cookie);
    return redirected;
  }
  const gated = portal || /^\/(?:protected|onboarding|auth\/mfa)(?:\/|$)/.test(path);
  if (!claims && gated) {
    const login = new URL("/auth/login", request.url);
    if (portal) login.searchParams.set("area", "customer");
    const fallback = portal ? "/my" : /^\/onboarding(?:\/|$)/.test(path) ? "/onboarding" : "/protected";
    if (path === "/auth/mfa") {
      const nested = authDestination(request.nextUrl.searchParams.get("next"), fallback);
      if (nested !== fallback) login.searchParams.set("next", nested);
    } else {
      const destination = authDestination(path + search, fallback);
      if (destination !== fallback || path !== fallback) login.searchParams.set("next", destination);
    }
    const redirected = NextResponse.redirect(login);
    for (const cookie of response.cookies.getAll()) redirected.cookies.set(cookie);
    return redirected;
  }

  return response;
}
