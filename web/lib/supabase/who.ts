import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Who is signed in, or null when nobody is. "unreachable" means the sign-in service gave no clear answer:
 * it was down, busy or too slow. That is not the same as signed out, and must never be treated as it.
 */
export async function whoIs(db: Pick<SupabaseClient, "auth">, limit = 8000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"unreachable">((give) => { timer = setTimeout(give, limit, "unreachable"); });
  const asked = db.auth.getClaims().then(({ data, error }) => {
    if (data?.claims) return data.claims;
    const status = error?.status ?? 0;
    const refused = !error || (status >= 400 && status < 500 && status !== 408 && status !== 429);
    return refused ? null : "unreachable" as const;
  }, () => "unreachable" as const);
  try { return await Promise.race([asked, late]); } finally { clearTimeout(timer); }
}

/** For a page. When the service gives no answer the page fails openly and offers "Load again", never a sign-in form. */
export async function visitor(db: Pick<SupabaseClient, "auth">) {
  const who = await whoIs(db);
  if (who === "unreachable") throw new Error("The sign-in service did not answer.");
  return who;
}
