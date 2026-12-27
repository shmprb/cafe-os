import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { explain, refusals } from "../../lib/failures";
import { ApiError, call, callOnce, meaningOf, signInState } from "../../lib/api";

test("only a missing answer or a broken connection leaves the outcome unknown", () => {
  const cases: [string | undefined, string, number, string][] = [
    ["P0001", "Add at least one menu item.", 409, "P0001"],
    ["P0001", "QUOTE_CHANGED", 409, "QUOTE_CHANGED"],
    ["P0001", "MFA_REQUIRED", 403, "MFA_REQUIRED"],
    ["42501", "permission denied for table customers", 403, "42501"],
    ["23505", 'duplicate key value violates unique constraint "x"', 409, "23505"],
    ["23503", "insert or update violates foreign key", 409, "23503"],
    ["22P02", "invalid input syntax for type uuid", 409, "22P02"],
    ["PGRST301", "JWT expired", 401, "SESSION_ENDED"],
    ["42501", "Sign in again with your confirmed email.", 401, "SESSION_ENDED"],
    ["57014", "canceling statement due to statement timeout", 503, "NOT_SAVED"],
    ["40001", "could not serialize access", 503, "NOT_SAVED"],
    ["40P01", "deadlock detected", 503, "NOT_SAVED"],
    ["53300", "too many connections", 503, "NOT_SAVED"],
    ["42883", "function does not exist", 503, "NOT_SAVED"],
    ["PGRST202", "Could not find the function", 503, "NOT_SAVED"],
    ["PGRST003", "Timed out acquiring connection", 503, "NOT_SAVED"],
    ["", "TypeError: fetch failed", 503, "OUTCOME_UNKNOWN"],
    [undefined, "", 503, "OUTCOME_UNKNOWN"],
    ["08006", "connection failure", 503, "OUTCOME_UNKNOWN"],
    ["57P01", "terminating connection", 503, "OUTCOME_UNKNOWN"],
    ["40003", "statement completion unknown", 503, "OUTCOME_UNKNOWN"],
    ["", "<html><body>502 Bad Gateway</body></html>", 503, "OUTCOME_UNKNOWN"],
  ];
  for (const [code, message, status, told] of cases) {
    const answer = explain({ code, message });
    assert.deepEqual([answer.status, answer.code], [status, told], `${code} ${message}`);
    // PostgreSQL's own wording is never shown: only sentences written for people pass through.
    if (code !== "P0001") assert.notEqual(answer.error, message);
  }
  for (const word of ["constructor", "__proto__", "toString"]) assert.equal(explain({ code: "42501", message: word }).error, explain({ code: "42501", message: "x" }).error);
});

test("every refusal the database can raise under a shared error class has its own sentence", () => {
  const folder = join(import.meta.dirname, "../../supabase/migrations");
  const raised = new Set<string>();
  for (const file of readdirSync(folder)) for (const [, sentence] of readFileSync(join(folder, file), "utf8").matchAll(/raise exception '((?:[^']|'')+)'\s+using errcode\s*=\s*'(?:42501|23505)'/gi)) raised.add(sentence.replaceAll("''", "'"));
  assert.ok(raised.size >= 10, `${raised.size} found`);
  const fallback = explain({ code: "42501", message: "" }).error;
  // Founder calls have their own route, which gives one answer for every refusal.
  assert.deepEqual([...raised].filter((sentence) => sentence !== "Founder access is required." && explain({ code: "42501", message: sentence }).error === fallback), []);
  for (const sentence of Object.values(refusals)) assert.doesNotMatch(sentence, /caf[eé]/i);
});

test("no sentence people read uses words from inside the system", () => {
  const folder = join(import.meta.dirname, "../../supabase/migrations");
  const raised = new Set<string>();
  for (const file of readdirSync(folder)) for (const [, sentence] of readFileSync(join(folder, file), "utf8").matchAll(/raise exception\s+'((?:[^']|'')+)'/gi)) raised.add(sentence.replaceAll("''", "'"));
  assert.ok(raised.size > 100, `${raised.size} found`);
  const inside = /caf[eé]|\breserv|settle|\bportal\b|\bclaim\b|simulation|organi[sz]ation|constraint|[A-Z]{3,}_[A-Z]+/i;
  for (const message of raised) for (const code of ["P0001", "42501", "23505"]) {
    const { error } = explain({ code, message });
    if (/^Founder|^Admin/.test(message) || (code === "P0001" && /^[A-Z_]+$/.test(message) && !Object.hasOwn(refusals, message))) continue;
    assert.doesNotMatch(error, inside, message);
  }
  assert.equal(explain({ code: "23505", message: 'duplicate key value violates unique constraint "outlets_organisation_id_name_key"' }).error, "An outlet with this name already exists.");
  assert.equal(explain({ code: "23505", message: 'duplicate key value violates unique constraint "customer_portal_links_organisation_id_user_id_key"' }).error, "Your account is already linked to this restaurant.");
  assert.equal(explain({ code: "23505", message: 'duplicate key value violates unique constraint "customer_portal_links_pkey"' }).error, "These points are already linked to another account. Ask the restaurant for help.");
  assert.doesNotMatch(explain({ code: "23505", message: 'duplicate key value violates unique constraint "constructor"' }).error, /function|constraint/);
});

test("a call always ends, and says what is certain", async (context) => {
  const real = globalThis.fetch;
  context.after(() => { globalThis.fetch = real; });
  const answer = (body: string, status = 200) => async () => new Response(body, { status });
  const outcomes: [typeof fetch, string][] = [
    [async () => { throw new TypeError("Failed to fetch"); }, "unknown"],
    [answer("not json"), "unknown"],
    [answer(""), "unknown"],
    [answer("<html>", 502), "unknown"],
    [answer('{"error":"x","code":"NOT_SAVED"}', 503), "unknown"],
    [answer('{"error":"x","code":"P0001"}', 409), "refused"],
    [answer("nope", 404), "refused"],
    [answer('{"error":"x","code":"ORIGIN_REFUSED"}', 403), "refused"],
    [answer('{"error":"x","code":"42501"}', 403), "no_access"],
    [answer('{"error":"MFA_REQUIRED","code":"MFA_REQUIRED"}', 403), "two_step"],
    [answer('{"error":"x"}', 401), "signed_out"],
    [(_url, init) => new Promise((_, refuse) => init!.signal!.addEventListener("abort", () => refuse(init!.signal!.reason))), "unknown"],
    [async (_url, init) => new Response(new ReadableStream({ start(stream) { init!.signal!.addEventListener("abort", () => stream.error(init!.signal!.reason)); } })), "unknown"],
  ];
  for (const [index, [reply, meaning]] of outcomes.entries()) {
    globalThis.fetch = reply;
    await assert.rejects(call("cafe_orders", {}, 40), (failure) => { assert.ok(failure instanceof ApiError); assert.equal(meaningOf(failure), meaning, `case ${index}`); return true; });
  }
  assert.equal(signInState.get(), "signed_out");
  globalThis.fetch = answer('{"data":[1]}');
  assert.deepEqual(await call("cafe_orders"), [1]);
  assert.equal(signInState.get(), null);
});

test("an unknown outcome is settled by the same request, and a clear answer is never repeated", async (context) => {
  const real = globalThis.fetch;
  context.after(() => { globalThis.fetch = real; });
  // A server that saves by request id, on a line that may drop before or after the save.
  for (let pattern = 0; pattern < 64; pattern += 1) {
    const saved = new Map<string, number>();
    let sent = 0;
    globalThis.fetch = async (_url, init) => {
      const { params } = JSON.parse(String(init!.body));
      const fate = (pattern >> (2 * sent)) & 3;
      sent += 1;
      if (fate === 1) throw new TypeError("lost on the way there");
      if (!saved.has(params.req)) saved.set(params.req, saved.size + 1);
      if (fate === 2) throw new TypeError("lost on the way back");
      if (fate === 3) return new Response("", { status: 504 });
      return Response.json({ data: saved.get(params.req) });
    };
    const result = await callOnce<number>("cafe_order_place", { req: "same" }, [0, 0]).catch(meaningOf);
    assert.ok(saved.size <= 1, `pattern ${pattern} saved ${saved.size}`);
    assert.ok(result === 1 || (result === "unknown" && sent === 3), `pattern ${pattern} gave ${result} after ${sent}`);
  }
  let asked = 0;
  globalThis.fetch = async () => { asked += 1; return Response.json({ error: "No", code: "P0001" }, { status: 409 }); };
  await assert.rejects(callOnce("cafe_order_place", {}, [0, 0]));
  assert.equal(asked, 1);
});

test("a page from before an update is told to refresh, not about ids", () => {
  const told = explain({ code: "P0001", message: "A submission ID is required." });
  assert.equal(told.status, 409);
  assert.match(told.error, /Refresh/);
});
