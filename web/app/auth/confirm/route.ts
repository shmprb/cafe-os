import { authDestination } from "@/components/auth/destinations";
import { createClient } from "@/lib/supabase/server";
import type { NextRequest } from "next/server";

/** This answer can carry a new sign-in, so nothing on the way may keep a copy. */
function go(path: string) {
  return new Response(null, { status: 307, headers: { Location: path, "Cache-Control": "private, no-store" } });
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const token_hash = params.get("token_hash");
  const type = params.get("type");

  if (token_hash && (type === "email" || type === "signup" || type === "recovery" || type === "magiclink" || type === "invite")) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) return go(authDestination(params.get("next"), type === "recovery" ? "/auth/update-password" : "/protected"));
  }

  return go("/auth/error");
}
