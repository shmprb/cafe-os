import { updateSession } from "@/lib/supabase/proxy";
import { NextResponse, type NextRequest } from "next/server";
import { missingPage } from "@/lib/missing";
import { customerAddress, customerSite, founderSite, loginDestination, rightAddress, routeAllowed, siteAddress, validSiteHost } from "@/lib/site";

export async function proxy(request: NextRequest) {
  const founder = founderSite();
  const customer = customerSite();
  const path = request.nextUrl.pathname;
  const host = request.headers.get("host")?.toLowerCase();
  if (!validSiteHost(host)) {
    return new NextResponse(null, { status: 421 });
  }
  // Forms save only at the site's own address, and sign-ins and printed QR cards belong to it. A visit to any other one is sent there.
  const home = founder ? null : rightAddress(request.headers.get("x-forwarded-host") ?? host ?? null, request.nextUrl);
  // Anything but a visit goes on to its route, which refuses it with an answer the screens can show.
  if (home && /^(?:GET|HEAD)$/.test(request.method)) return NextResponse.redirect(home, { status: 308, headers: { "Cache-Control": "public, max-age=300" } });
  if (!founder && !customer && /^(GET|HEAD)$/.test(request.method)) {
    const query = request.nextUrl.searchParams;
    const portal = /^\/my(?:\/|$)/.test(path);
    if (portal || (path === "/auth/login" && query.get("area") === "customer")) {
      const target = new URL("/auth/login", customerAddress());
      if (portal) {
        target.pathname = path;
        target.search = request.nextUrl.search;
      } else {
        const next = loginDestination(query.get("next"), true);
        if (next !== "/my") target.searchParams.set("next", next);
      }
      return NextResponse.redirect(target, { headers: { "Cache-Control": "private, no-store" } });
    }
  }
  if (!routeAllowed(path, founder, customer)) return path.startsWith("/api/") ? NextResponse.json({ error: "Not found" }, { status: 404 }) : missingPage(founder ? "/admin" : customer ? "/my" : "/");
  if (customer && path === "/") return NextResponse.redirect(new URL("/my", customerAddress()));
  if (founder && path === "/") return NextResponse.redirect(new URL("/admin", siteAddress()!));
  if (!/^\/(admin|founder|sign-in|protected|onboarding|my|auth)(?:\/|$)/.test(path)) return NextResponse.next();
  const response = await updateSession(request);
  if (founder) {
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|_next/webpack-hmr).*)"],
};
