import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies) {
        for (const { name, value } of cookies) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();

  const path = request.nextUrl.pathname;
  const portal = /^\/my(?:\/|$)/.test(path);
  const gated = portal || /^\/(?:protected|onboarding|auth\/mfa)(?:\/|$)/.test(path);
  if (!data?.claims && gated) {
    const login = new URL("/auth/login", request.url);
    if (portal) login.searchParams.set("area", "customer");
    if (path !== "/protected" && path !== "/my" && path !== "/auth/mfa") login.searchParams.set("next", path);
    const redirected = NextResponse.redirect(login);
    for (const cookie of response.cookies.getAll()) redirected.cookies.set(cookie);
    return redirected;
  }

  return response;
}
