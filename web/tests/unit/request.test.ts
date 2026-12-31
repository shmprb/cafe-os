import { test } from "node:test";
import assert from "node:assert/strict";
import { readJson } from "../../lib/request";

const site = "https://restaurant.example";
process.env.CAFE_ORIGIN = site;

function post(body: BodyInit | null, headers: Record<string, string> = {}) {
  return new Request(site + "/api/cafe", { method: "POST", body, headers: { origin: site, "content-type": "application/json", ...headers }, duplex: "half" } as RequestInit);
}
/** A body that arrives in pieces, with no declared length. */
function pieces(...parts: (string | Uint8Array)[]) {
  const encoder = new TextEncoder();
  return new ReadableStream({ start(stream) { for (const part of parts) stream.enqueue(typeof part === "string" ? encoder.encode(part) : part); stream.close(); } });
}

test("a request from this site's own pages is read, however it is cut up", async () => {
  assert.deepEqual(await readJson(post('{"op":"x"}'), 100), { body: { op: "x" }, size: 10 });
  assert.deepEqual(await readJson(post('{"op":"x"}', { "content-type": "Application/JSON; charset=utf-8" }), 100), { body: { op: "x" }, size: 10 });
  const whole = new TextEncoder().encode('{"name":"Maître ₹ क"}');
  for (let cut = 1; cut < whole.length; cut++)
    assert.deepEqual(await readJson(post(pieces(whole.slice(0, cut), whole.slice(cut))), 100), { body: { name: "Maître ₹ क" }, size: whole.length });
});

test("other sites, other formats, oversized and broken bodies are refused", async () => {
  const code = async (request: Request, limit = 100) => { const result = await readJson(request, limit); return "body" in result ? "read" : `${result.status} ${result.code}`; };
  for (const origin of ["", "null", "https://other.example", "http://restaurant.example", site + ":8443", site + ".other.example", site.toUpperCase()])
    assert.equal(await code(post("{}", { origin })), "403 ORIGIN_REFUSED");
  for (const type of ["text/plain", "application/jsonp", "application/x-www-form-urlencoded", ""])
    assert.equal(await code(post("{}", { "content-type": type })), "403 ORIGIN_REFUSED");
  assert.equal(await code(post(JSON.stringify("a".repeat(98)))), "read");
  assert.equal(await code(post(JSON.stringify("a".repeat(99)))), "413 REQUEST_TOO_LARGE");
  assert.equal(await code(post(pieces(..."x".repeat(30).split("").map(() => "aaaa")))), "413 REQUEST_TOO_LARGE");
  assert.equal(await code(post("{}", { "content-length": "5000" })), "413 REQUEST_TOO_LARGE");
  for (const body of ["", "{", "{}{}", "undefined"]) assert.equal(await code(post(body)), "400 INVALID_REQUEST");
  assert.equal(await code(post(null)), "400 INVALID_REQUEST");
  assert.equal(await code(post(pieces(new Uint8Array([0x22, 0xff, 0xfe, 0x22])))), "400 INVALID_REQUEST");
});
