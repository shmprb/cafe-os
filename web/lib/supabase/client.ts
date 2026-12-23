import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  const { auth } = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
  return { auth };
}
