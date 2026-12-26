/**
 * The page for an address this site does not answer. The proxy sends it whole: passing the visit on to
 * the app's own not-found page would make the server call itself, which fails behind HTTPS.
 */
export function missingPage(home: string) {
  const page = `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><meta name="theme-color" content="#0c0c0e"><title>Page not found · Maître</title><style>
html{color-scheme:dark}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;box-sizing:border-box;color:#fff;background:radial-gradient(60% 46% at 50% 42%,#2b2c30,#0000),#0c0c0e;font:400 17px/1.5 Figtree,system-ui,sans-serif;text-align:center}
svg{width:112px;height:112px;color:#d5d6da}h1{margin:24px 0 8px;font-size:clamp(28px,6vw,40px);line-height:1.1;font-weight:600;letter-spacing:-.02em}p{margin:0 0 24px;color:#b4b5ba}a{display:inline-block;padding:12px 20px;border-radius:10px;color:#0c0c0e;background:#fff;font-weight:600;text-decoration:none}a:focus-visible{outline:2px solid #fff;outline-offset:3px}
</style></head><body><main><svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><circle cx="16" cy="9" r="2.3"/><path d="M6 21a10 10 0 0 1 20 0Z"/><rect x="4.5" y="22.8" width="23" height="2.2" rx="1.1"/></svg><h1>This page does not exist</h1><p>The address may be mistyped, or the page may have moved.</p><a href="${home}">Go to the home page</a></main></body></html>`;
  return new Response(page, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
