import { browserSite, sessionCookies } from "../site";

/**
 * Waits for an answer for at most 20 seconds. However it fails, by a dropped connection, a download
 * that did not arrive, a server that is down or a reply that is not the service's own, the person
 * reads the same sentence and can press again.
 */
function reach<T>(start: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  const failure = new Error("Could not reach Maître. Check your connection and try again.");
  return new Promise((answered, failed) => {
    const timer = setTimeout(() => { failed(failure); stop.abort(); }, 20000);
    start(stop.signal).then(answered, () => failed(failure)).finally(() => clearTimeout(timer));
  });
}

const request: typeof fetch = (input, init) => reach(async (signal) => {
  const response = await fetch(input, { ...init, signal });
  // The whole answer is read here, so one that stops half way is given up too.
  const body = await response.text();
  if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
  if (body) JSON.parse(body);
  return new Response(body || null, response);
});

/** Sign-in for the browser. The library is large, so it is fetched when someone signs in or out, never with a page. */
export async function createClient() {
  const { createBrowserClient } = await reach(() => import("@supabase/ssr"));
  const site = browserSite(window.location.hostname);
  const founder = site === "founder";
  const { auth } = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { fetch: request },
      cookieOptions: sessionCookies(founder, window.location.protocol === "https:", site === "customer"),
      ...(founder && { auth: { detectSessionInUrl: false } }),
    },
  );
  return { auth };
}
