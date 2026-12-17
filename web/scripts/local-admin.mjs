import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const projectUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321");
function client(key) {
  return createClient(projectUrl.origin, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export function localAdmin() {
  assert.ok(['127.0.0.1','localhost'].includes(projectUrl.hostname) && projectUrl.protocol==='http:')

  const result = spawnSync(process.execPath, [
    resolve("node_modules/supabase/dist/supabase.js"), "status", "-o", "env",
  ], { encoding: "utf8" });

  if (result.error || result.status !== 0) {
    throw new Error("Start the local Supabase stack before loading demo records.");
  }
  const values = new Map();
  for (const line of result.stdout.split(/\r?\n/)) {
    const match = line.match(/^(API_URL|SECRET_KEY|SERVICE_ROLE_KEY)="?([^"]+)"?$/);
    if (match) values.set(match[1], match[2]);
  }
  const localUrl = values.get("API_URL");
  const secret = values.get("SECRET_KEY") ?? values.get("SERVICE_ROLE_KEY");
  assert.ok(localUrl && new URL(localUrl).origin === projectUrl.origin,
    "The application URL must match the local Supabase stack.");
  assert.ok(secret, "The local Supabase stack did not report an admin key.");
  return client(secret);
}
