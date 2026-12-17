import { authDestination } from "@/components/auth/destinations";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const token_hash = params.get("token_hash");
  const type = params.get("type");

  if (token_hash && (type === "email" || type === "signup" || type === "recovery" || type === "magiclink" || type === "invite")) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) redirect(authDestination(params.get("next"), type === "recovery" ? "/auth/update-password" : "/protected"));
  }

  redirect("/auth/error");
}
