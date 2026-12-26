import { updateSession } from "@/lib/supabase/proxy";
import { NextResponse, type NextRequest } from "next/server";
import { founderSite, founderHost, routeAllowed } from "@/lib/site";

export async function proxy(request: NextRequest) {
  const founder = founderSite();
  const path = request.nextUrl.pathname;
  const host = request.headers.get("host")?.toLowerCase();
  if (founder ? !host?.startsWith(founderHost + ":") || "http://" + host !== process.env.CAFE_ORIGIN
              : host?.split(":")[0] === founderHost) {
    return new NextResponse(null, { status: 421 });
  }
  if (!routeAllowed(path, founder)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (founder && path === "/") return NextResponse.redirect(new URL("/admin", process.env.CAFE_ORIGIN));
  if (!/^\/(admin|founder|sign-in|protected|onboarding|my|auth)(?:\/|$)/.test(path)) return NextResponse.next();
  const response = await updateSession(request);
  if (founder) {
    response.headers.set("X-Frame-Options", "DENY");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|_next/webpack-hmr).*)"],
};
