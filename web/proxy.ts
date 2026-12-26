import { updateSession } from "@/lib/supabase/proxy";
import type { NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: ["/founder", "/protected/:path*", "/onboarding/:path*", "/my/:path*", "/auth/:path*"],
};
