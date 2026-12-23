import assert from "node:assert/strict";
import { test } from "node:test";
import { validateHandoff } from "./handoff.mjs";
import { secretFindings } from "./secrets.mjs";
import { boundaryFindings } from "./supabase-boundary.mjs";

test("secret findings use rule labels without printing values", () => {
  const token = "ghp_" + "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef012345";
  assert.deepEqual(secretFindings("src/example.ts", "export const value = '" + token + "';"), [
    { line: 1, rule: "GitHub token" },
  ]);
  assert.deepEqual(secretFindings(".env.production", "ENV=production"), [
    { line: 1, rule: "local environment file in Git inputs" },
  ]);
});

test("public configuration and environment templates pass", () => {
  assert.deepEqual(secretFindings(".env.example", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_example"), []);
  assert.deepEqual(secretFindings("module.ts", "const apiKey = process.env.UPSTREAM_API_KEY;"), []);
  assert.deepEqual(secretFindings("form.tsx", 'autocomplete={newPassword ? "new-password" : "current-password"}'), []);
  const sampleValue = "Cafes" + "Qp6dr57Yt19Fs13R";
  assert.deepEqual(secretFindings(".env.example", "API_KEY=" + sampleValue), [
    { line: 1, rule: "hard-coded credential assignment" },
  ]);
});

test("runtime boundary catches SDK imports, server imports and elevated key names", () => {
  assert.equal(boundaryFindings("web/app/page.tsx", "export { createClient } from '@supabase/supabase-js'").length, 1);
  assert.equal(boundaryFindings("web/features/checkout.tsx",
    "'use strict'; 'use client'; const server = import('../lib/supabase/server');").length, 1);
  assert.equal(boundaryFindings("web/lib/queries.ts", "const db = require('pg');").length, 1);
  assert.equal(boundaryFindings("web/app/page.tsx",
    "const key = process.env['NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY'];").length, 1);
});

test("approved session factory and usage pass the runtime boundary", () => {
  assert.deepEqual(boundaryFindings("web/lib/supabase/server.ts", "import { createServerClient } from '@supabase/ssr'"), []);
  assert.deepEqual(boundaryFindings("web/app/page.tsx", "import { createClient } from '@/lib/supabase/server'"), []);
  assert.deepEqual(boundaryFindings("web/components/form.tsx", "'use client'; import { createClient } from '@/lib/supabase/client'"), []);
});

test("handoff rejects mismatched dates, unknown features and unrecorded completion", () => {
  const list = { features: [
    { id: "harness", title: "Gate", status: "complete" },
    { id: "pilot", title: "Pilot", status: "pending" },
  ] };
  const handoff = { updated: "2026-12-19", focus: "pilot", nextSteps: ["Set up staging."] };
  const progress = "2026-12-19 | harness | Gate passed.";
  assert.equal(validateHandoff(list, handoff, progress), 2);
  assert.throws(() => validateHandoff(list, { ...handoff, updated: "2026-12-18" }, progress), /latest progress date/);
  assert.throws(() => validateHandoff(list, { ...handoff, focus: "unknown" }, progress), /known focus/);
  assert.throws(() => validateHandoff(list, handoff, progress.replace("harness", "pilot")), /no progress entry/);
});
