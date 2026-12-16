import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const projectUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321");
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const password = "LocalCafeDemo26!";
const mode = process.argv[2];

const cornerCup = { id: "147ff4c0-f447-4ace-a593-8d08ffe57551", name: "Corner Cup" };
const dailyDrip = { id: "75b611f7-0802-4f1b-bf5a-cacae845f2e7", name: "Daily Drip" };
const market = { id: "69a94881-6e4f-4dd7-9034-54f8b0833b40", organisation_id: cornerCup.id, name: "Market Road" };
const riverside = { id: "d2d55527-41eb-47aa-b7b4-afd3864cbe10", organisation_id: cornerCup.id, name: "Riverside" };
const station = { id: "737873a7-0367-418d-a783-27cfdc80d279", organisation_id: dailyDrip.id, name: "Station Road" };
const outlets = [market, riverside, station];
const customers = [
  { id: "7a3cd3e0-28d5-486b-96ca-8da9f175d28e", organisation_id: cornerCup.id, registration_outlet_id: market.id, display_name: "Aarav Rao" },
  { id: "9d6471db-4ab1-4d60-b085-a087a6d72a10", organisation_id: cornerCup.id, registration_outlet_id: riverside.id, display_name: "Meera Shah" },
  { id: "c1aeef7c-e137-48f6-8fdc-d04270dab086", organisation_id: dailyDrip.id, registration_outlet_id: station.id, display_name: "Kabir Das" },
];
const accounts = [
  { email: "owner@cornercup.example.com", cafe: cornerCup, role: "owner", outlets: [market.id, riverside.id] },
  { email: "staff@cornercup.example.com", cafe: cornerCup, role: "staff", outlets: [market.id] },
  { email: "owner@dailydrip.example.com", cafe: dailyDrip, role: "owner", outlets: [station.id] },
];

function client(key) {
  return createClient(projectUrl.origin, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

function checked(result, operation) {
  if (result.error) throw new Error(operation + " failed. " + result.error.message);
  return result.data;
}

function localAdmin() {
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

async function seed() {
  const admin = localAdmin();
  const demoUsers = new Map();
  for (let page = 1; demoUsers.size < accounts.length; page += 1) {
    const { users } = checked(await admin.auth.admin.listUsers({ page, perPage: 100 }), "List local users");
    for (const user of users) {
      if (accounts.some(({ email }) => email === user.email)) demoUsers.set(user.email, user.id);
    }
    if (users.length < 100) break;
  }

  const memberships = [];
  const assignments = [];
  for (const account of accounts) {
    let userId = demoUsers.get(account.email);
    if (!userId) {
      const { user } = checked(await admin.auth.admin.createUser({
        email: account.email,
        password,
        email_confirm: true,
      }), "Create fictional account");
      userId = user.id;
    }
    memberships.push({ organisation_id: account.cafe.id, user_id: userId, role: account.role });
    if (account.role === "staff") {
      assignments.push({ organisation_id: account.cafe.id, user_id: userId, outlet_id: account.outlets[0] });
    }
  }

  for (const [table, records] of [
    ["organisations", [cornerCup, dailyDrip]],
    ["outlets", outlets],
    ["organisation_memberships", memberships],
    ["outlet_assignments", assignments],
    ["customers", customers],
  ]) {
    checked(await admin.from(table).upsert(records, { ignoreDuplicates: true }), "Seed " + table);
  }
  console.log("Seeded two fictional cafés, three outlets, three customer records and three demo logins.");
}

async function verify() {
  assert.ok(publishableKey, "Set the local Supabase publishable key in .env.local.");
  const anonymous = await client(publishableKey).from("customers").select("id");
  assert.equal(anonymous.error?.code, "42501", "Guests must lack permission to read customers.");
  console.log("Guests cannot read customer records.");

  for (const account of accounts) {
    const scoped = client(publishableKey);
    checked(await scoped.auth.signInWithPassword({ email: account.email, password }), "Sign in for " + account.email);
    const results = await Promise.all([
      scoped.from("organisations").select("id,name"),
      scoped.from("outlets").select("id"),
      scoped.from("customers").select("id"),
      scoped.from("organisation_memberships").select("organisation_id,role"),
      scoped.from("customers").select("id").in("id", customers
        .filter((customer) => !account.outlets.includes(customer.registration_outlet_id))
        .map((customer) => customer.id)),
    ]);
    const [cafes, availableOutlets, availableCustomers, memberships, restrictedCustomers] =
      results.map((result) => checked(result, "Read with " + account.email));
    assert.deepEqual(cafes, [account.cafe]);
    assert.deepEqual(memberships, [{ organisation_id: account.cafe.id, role: account.role }]);
    assert.deepEqual(availableOutlets.map(({ id }) => id).sort(), [...account.outlets].sort());
    assert.deepEqual(availableCustomers.map(({ id }) => id).sort(), customers
      .filter((customer) => account.outlets.includes(customer.registration_outlet_id))
      .map((customer) => customer.id).sort());
    assert.deepEqual(restrictedCustomers, [], "Known out-of-scope customer IDs must stay inaccessible.");

    const change = await scoped.from("organisations").update({ name: account.cafe.name }).eq("id", account.cafe.id);
    assert.equal(change.error?.code, "42501", "Demo accounts have read-only access to the foundation.");
    console.log(account.cafe.name + " " + account.role + " sees only the expected outlets and customer records.");
  }
}

try {
  assert.ok(["127.0.0.1", "localhost"].includes(projectUrl.hostname),
    "These demo commands are restricted to the local Supabase stack.");
  assert.equal(projectUrl.protocol, "http:");
  assert.equal(projectUrl.pathname, "/");
  if (mode === "seed") await seed();
  else if (mode === "verify") await verify();
  else throw new Error("Choose a seed or verify command.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

