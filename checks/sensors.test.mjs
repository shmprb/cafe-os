import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { guideFindings, screenNames } from "./guide-names.mjs";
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

// Made-up values, put together here so that this file passes its own scan.
const opaque = "k7Qp2mZx9" + "RtB4vWn8LsD1";
const symbols = "x9#Kq!vT2$mL" + "p8&Rz4@w%Yb";
const hex = "9f2c4e7a1b8d3f60" + "5a7c9e1b3d5f7a90";

test("a secret is found however it is written", () => {
  const forms = [
    // settings files, shells and containers
    `MSG91_AUTH_KEY=${opaque}`, `WHATSAPP_TOKEN="${opaque}"`, `JWT_SECRET='${opaque}'`, `CAFE_OPERATOR_KEY=${opaque}`, `DB_PASSWORD=${opaque}`,
    `a=1\r\nAPI_TOKEN=${opaque}\r\nb=2`, `export WHATSAPP_ACCESS_TOKEN=${opaque}`, `$env:CAFE_OPERATOR_KEY = '${opaque}'`, `setx MSG91_AUTH_KEY ${opaque}`,
    `ENV WHATSAPP_ACCESS_TOKEN ${opaque}`, `ENV MSG91_AUTH_KEY=${opaque}`, `docker run -e API_TOKEN=${opaque} image`, `tool --api-key ${opaque}`, `tool --token=${opaque}`,
    `  token: ${opaque}`, `  - WHATSAPP_TOKEN=${opaque}`, `- name: WHATSAPP_TOKEN\n  value: ${opaque}`, `//registry.npmjs.org/:_authToken=${opaque}`, `machine x login y password ${opaque}`,
    // JSON, XML and code
    `{ "sms": { "token": "${opaque}" } }`, `{\n  "token":\n    "${opaque}"\n}`, `{ name: "WHATSAPP_TOKEN", value: "${opaque}" }`, `<add key="ApiToken" value="${opaque}"/>`,
    "const token = `" + opaque + "`;", `config.sms.token = "${opaque}";`, `config["auth-token"] = "${opaque}"`, `const token: string = "${opaque}";`, `const accessToken =\n  "${opaque}";`,
    `const token = process.env.TOKEN ?? "${opaque}";`, `const token = process.env["TOKEN"] || "${opaque}";`, `token = os.getenv("TOKEN", "${opaque}")`, `const operatorKey = "${opaque}" as const`,
    `<Client apiKey="${opaque}" />`, `<Client apiKey={"${opaque}"} />`, `tokens: ["${opaque}"]`, `password: "${symbols}"`, `appSecret = "${hex}"`, `{ url: "https://x.y/a1b2c3d4e5f6g7h8i9", token: "${opaque}" }`,
    // sent with a request
    `headers: { Authorization: "Bearer ${opaque}" }`, `curl -H "Authorization: Bearer ${opaque}" https://x.y`, `headers.set("x-api-key", "${opaque}")`, `fetch("https://api.x.y/send?authkey=${opaque}&to=1")`,
    `redis://:${opaque}@cache:6379`, `https://bot:${opaque}@git.x.y/repo`, "postgres://postgres:" + "short1@db:5432/x",
    // no name beside it
    `login("${"sbp_" + hex}")`, `login("${"npm_" + opaque + opaque}")`, `login("${"rzp_live_" + opaque + opaque}")`, `login("${"sb_secret_" + opaque}")`,
    // words somebody chose, which the older rule already caught
    `password: "${"correcthorse" + "battery"}"`, `const apiKey = "${"abcdefghij" + "klmnop"}"`,
  ];
  for (const form of forms) assert.equal(secretFindings("web/lib/example.ts", form).length, 1, form);
  assert.equal(secretFindings("deploy.yml", "smtp_password: " + "abcdefghij" + "klmnop").length, 1);
  assert.deepEqual(secretFindings("a.json", `{\n  "sms": {\n    "token": "${opaque}"\n  }\n}`).map(({ line }) => line), [3]);
});

test("ordinary text that only looks like a secret passes", () => {
  for (const line of [
    '{ key: "Cross-Origin-Opener-Policy", value: "same-origin" }', "select token_hash from cafe_private.invitations_v20261226", "const apiKey = process.env.UPSTREAM_API_KEY_20261226;",
    `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_${opaque}`, 'token: "8f14e45f-ceea-467f-a8f1-0d6c1b2a3e4f"', "API_KEY=your-publishable-or-anon-key-2026", "Authorization: `Bearer ${session.access_token1}`",
    'tokenUrl: "https://oauth2.googleapis.com/token/v2/a1b2"', 'token: "./lib/supabase/v2/token-20261226.ts"', "const token = readTokenFromHeaderV2(request)", "postgres://${user}:${password}@db:5432/x", "redis://:$REDIS_PASSWORD@cache", `"node_modules/js-tokens": {\n "integrity": "sha512-${opaque}${opaque}=="`,
  ]) assert.deepEqual(secretFindings("web/lib/example.ts", line), [], line);
});

test("runtime boundary catches SDK imports, server imports and elevated key names", () => {
  assert.equal(boundaryFindings("web/app/page.tsx", "export { createClient } from '@supabase/supabase-js'").length, 1);
  assert.equal(boundaryFindings("web/features/checkout.tsx",
    "'use strict'; 'use client'; const server = import('../lib/supabase/server');").length, 1);
  assert.equal(boundaryFindings("web/lib/queries.ts", "const db = require('pg');").length, 1);
  assert.equal(boundaryFindings("web/app/page.tsx",
    "const key = process.env['NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY'];").length, 1);
});

test("the app may read only its own settings, however the read is written", () => {
  const key = "CAFE_OPERATOR_KEY";
  const refused = [
    `process.env.${key}`, `process.env['${key}']`, `process.env[\`${key}\`]`, `process?.env?.${key}`, `process.env!.${key}`, `(process.env as Record<string, string>).${key}`, `globalThis.process.env.${key}`,
    `process["env"]["${key}"]`, `import.meta.env.${key}`, `const { ${key} } = process.env`, `const { ${key}: key = "x" } = process.env`, `const { "${key}": key } = process.env`, `const { env: { ${key} } } = process`,
    `let key; ({ ${key}: key } = process.env)`, `function f({ ${key} } = process.env) {}`, `"${key}" in process.env`, `import p from "node:process"; p.env.${key}`, `import * as p from "process"; p.env.${key}`, `const p = process; p.env.${key}`,
    `fetch(url + "/rest/v1/x", { headers: { apikey: process.env.${key}! } })`, "process.env.MARKETING_DATABASE_URL", "process.env.MSG91_AUTH_KEY",
    // the whole environment handed on, or a name worked out later
    "const { NODE_ENV, ...rest } = process.env", "const env = process.env", "const { env } = process", 'import { env } from "node:process"', "const all = { ...process.env }", "Object.keys(process.env)",
    "const read = (name: string) => process.env[name]", 'process.env["CAFE_" + "OPERATOR_KEY"]', "process.env[`CAFE_${name}`]",
  ];
  for (const source of refused) assert.equal(boundaryFindings("web/lib/example.tsx", source).length, 1, source);
  for (const source of [
    'process.env.NODE_ENV === "development"', 'process.env.CAFE_LISTED ?? ""', 'process.env["CAFE_BUILT_FOR"]', 'const { CAFE_ORIGIN, NODE_ENV: mode = "production" } = process.env', "function f(value = process.env.CAFE_ORIGIN) {}",
    "const config = { env: { CAFE_BUILT_FOR: built } }", "function live({ every, env = browser }) { return env.now(); }", "const { env } = options; env.now()", 'typeof process !== "undefined"', `const text = "process.env.${key} is not read here";`,
  ]) assert.deepEqual(boundaryFindings("web/lib/example.tsx", source), [], source);
});

test("the local check names updates the database is missing, holds in an earlier form or should not have", async () => {
  const start = process.cwd();
  process.chdir(fileURLToPath(new URL("../web/", import.meta.url))); // the local scripts read the project they are started in
  const { updateProblems } = await import("../web/scripts/private.mjs").finally(() => process.chdir(start));
  const files = [{ name: "1.sql", checksum: "a" }, { name: "2.sql", checksum: "b" }];
  assert.deepEqual(updateProblems(files, [{ name: "1.sql", checksum: "a" }, { name: "2.sql", checksum: "b" }]), []);
  assert.deepEqual(updateProblems(files, [{ name: "1.sql" }, { name: "2.sql", checksum: null }]), [], "rows from before fingerprints are unknown, not changed");
  assert.match(updateProblems(files, [{ name: "1.sql", checksum: "a" }]).join(), /^Not in the database yet[^]*2\.sql$/);
  assert.match(updateProblems(files, [{ name: "1.sql", checksum: "old" }, { name: "2.sql", checksum: "b" }]).join(), /^Changed after[^]*1\.sql$/);
  assert.match(updateProblems(files, [{ name: "1.sql", checksum: "a" }, { name: "2.sql", checksum: "b" }, { name: "3.sql" }]).join(), /^In the database but not[^]*3\.sql$/);
  assert.equal(updateProblems(files, []).length, 1);
  assert.equal(updateProblems(files, [{ name: "1.sql", checksum: "old" }, { name: "3.sql", checksum: "c" }]).length, 3);
});

test("a guide may put only names from the screens in bold", () => {
  const names = screenNames(['<Tab label="Vouchers and referrals" /><Button>Save reward</Button><p>Tables &amp; QR</p>', 'const steps = ["Received", \'Ready\'];']);
  assert.deepEqual(guideFindings("Open **Vouchers and referrals**, then **Tables & QR**. **Received → Ready**. **Save reward** took **14.37 ms**.\n**Not ready yet:** the limit.", names), []);
  assert.deepEqual(guideFindings("Open **Marketing**.\nChoose **Referrals**, then **Received → Served**.", new Set([...names, "Marketing"])), [{ line: 2, name: "Referrals" }, { line: 2, name: "Served" }]);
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
