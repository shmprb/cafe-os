import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";

// A sign-in service that renews every session, so each request below carries a changed cookie.
const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = (expires: number) => `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: "11111111-1111-4111-8111-111111111111", aal: "aal1", exp: expires, session_id: "s" })}.c2ln`;
const now = () => Math.floor(Date.now() / 1000);
const user = { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "guest@example.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const session = (expires: number, padding = "") => ({ access_token: token(expires), refresh_token: "again" + padding, expires_at: expires, expires_in: 3600, token_type: "bearer", user });
let service: Server;
let known = true;
let updateSession: typeof import("../../lib/supabase/proxy").updateSession;

before(async () => {
  service = createServer((request, response) => {
    response.setHeader("Content-Type", "application/json");
    if (request.url?.startsWith("/auth/v1/token") && known) return response.end(JSON.stringify(session(now() + 3600, "x".repeat(5000))));
    if (request.url?.startsWith("/auth/v1/user") && known) return response.end(JSON.stringify(user));
    response.statusCode = 400;
    response.end(JSON.stringify({ code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" }));
  });
  await new Promise<void>((done) => service.listen(0, "127.0.0.1", done));
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${(service.address() as AddressInfo).port}`;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "public";
  ({ updateSession } = await import("../../lib/supabase/proxy"));
});
after(() => { service.close(); });

const visit = (path: string, signedIn = true) => updateSession(new NextRequest("http://127.0.0.1:3000" + path, {
  headers: signedIn ? { cookie: `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session(now() - 60))).toString("base64url")}` } : {},
}));

/** What the web's shared caches go by. */
function shareable(headers: Headers) {
  return !/no-store/.test(headers.get("cache-control") ?? "") || !/private/.test(headers.get("cache-control") ?? "");
}

test("an answer that carries a sign-in is never one a shared cache may keep", async () => {
  for (const path of ["/auth/error", "/auth/login", "/my", "/my/rewards?_rsc=1", "/protected/checkout", "/onboarding"]) {
    const response = await visit(path);
    const cookies = response.headers.getSetCookie();
    assert.ok(cookies.some((cookie) => /^sb-127-auth-token/.test(cookie) && !/Max-Age=0/i.test(cookie)), `${path} renews the sign-in`);
    assert.equal(response.headers.get("location"), null, path);
    assert.equal(shareable(response.headers), false, path);
  }
  // No sign-in, nothing to protect: prebuilt pages stay quick.
  const plain = await visit("/auth/login", false);
  assert.equal(plain.headers.getSetCookie().length, 0);
  assert.equal(plain.headers.get("cache-control"), null);
});

test("a redirect keeps the changed cookies and the rule that goes with them", async () => {
  known = false;
  const path = "/my/rewards?c=22222222-2222-4222-8222-222222222222";
  try {
    const response = await visit(path);
    assert.equal(new URL(response.headers.get("location")!).pathname, "/auth/login");
    assert.equal(new URL(response.headers.get("location")!).searchParams.get("next"), path);
    assert.ok(response.headers.getSetCookie().length > 0);
    assert.equal(shareable(response.headers), false);
  } finally { known = true; }
});

test("cookies are HTTPS only when the site is, and redirects stay on its address", async () => {
  process.env.CAFE_ORIGIN = "https://maitre.app";
  try {
    const cookies = (await visit("/my")).headers.getSetCookie();
    assert.ok(cookies.length > 1 && cookies.every((cookie) => /; Secure/i.test(cookie)), cookies.map((cookie) => cookie.slice(0, 30) + cookie.slice(-60)).join("\n"));
    assert.equal(new URL((await visit("/protected", false)).headers.get("location")!).origin, "https://maitre.app");
  } finally { delete process.env.CAFE_ORIGIN; }
  assert.ok((await visit("/my")).headers.getSetCookie().every((cookie) => !/; Secure/i.test(cookie)));
});

test("a sign-in service that does not answer signs nobody out", async () => {
  const address = process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  try {
    const response = await visit("/protected/checkout");
    assert.equal(response.headers.get("location"), null);
    assert.ok(!response.headers.getSetCookie().some((cookie) => /Max-Age=0/i.test(cookie)));
  } finally { globalThis.fetch = real; process.env.NEXT_PUBLIC_SUPABASE_URL = address; }
});
