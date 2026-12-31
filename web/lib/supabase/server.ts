import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { customerSite, founderSite, secureSite, sessionCookies } from "../site";

/** A client for one request. Never keep it for another: it carries that visitor's sign-in. */
export async function createClient() {
  await io();
  const jar = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: sessionCookies(founderSite(), secureSite(), customerSite()),
      cookies: {
        getAll: () => jar.getAll(),
        // Route handlers answer "no-store" themselves. A page cannot set cookies, and the proxy has already done it.
        setAll(changes) {
          try {
            for (const { name, value, options } of changes) jar.set(name, value, options);
          } catch {}
        },
      },
    },
  );
}
