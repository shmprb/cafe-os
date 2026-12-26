import { createBrowserClient } from "@supabase/ssr";
import { founderCookies, founderHost } from "../site";

export function createClient() {
  const { auth } = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    typeof window !== "undefined" && window.location.hostname === founderHost
      ? { cookieOptions: founderCookies, auth: { detectSessionInUrl: false } }
      : {},
  );
  return { auth };
}
