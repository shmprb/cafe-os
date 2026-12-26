import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../../lib/api";
import { createLive, createRequestId, newId } from "../../lib/live";

const settle = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };

/** A page whose clock, visibility and luck the test controls. */
function stage(random = () => 0.5) {
  let visible = true;
  let tell = () => {};
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  return {
    env: { now: () => Date.now(), random, visible: () => visible, wake: (next: () => void) => { tell = next; return () => { tell = () => {}; }; } },
    async pass(time: number, step = 100) { for (let at = 0; at < time; at += step) { mock.timers.tick(step); await settle(); } },
    async look(next: boolean) { visible = next; tell(); await settle(); },
  };
}
const later = <T>(wait: number, value: () => T) => new Promise<T>((done, refuse) => setTimeout(() => { try { done(value()); } catch (failure) { refuse(failure); } }, wait));

test("a slow answer never replaces a newer one, over many random runs", async (context) => {
  context.after(() => mock.timers.reset());
  for (let run = 0; run < 120; run += 1) {
    let seed = run * 7919 + 1;
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    mock.timers.reset();
    const page = stage(random);
    let server = 0, asking = 0, most = 0;
    const live = createLive<number>({ every: 400, env: page.env });
    const seen: number[] = [];
    live.subscribe(() => { const { data } = live.get(); if (data !== undefined) seen.push(data); });
    const stop = live.start(async () => {
      asking += 1; most = Math.max(most, asking);
      const arrive = random() * 900, back = random() * 900, fails = random() < 0.25;
      try {
        const value = await later(arrive, () => server);
        return await later(back, () => { if (fails) throw new ApiError("lost"); return value; });
      } finally { asking -= 1; }
    });
    for (let step = 0; step < 40; step += 1) {
      const chance = random();
      if (chance < 0.2) {
        // A change, whose own reply says what the record is now.
        const change = live.act(async () => { const value = await later(random() * 300, () => ++server); await later(random() * 300, () => 0); return value; }).then((value) => { if (value > (live.get().data ?? -1)) live.put(() => value); });
        void change;
      } else if (chance < 0.3) await page.look(false);
      else if (chance < 0.5) await page.look(true);
      await page.pass(random() * 600);
    }
    await page.look(true);
    await page.pass(130_000, 500);
    for (let i = 1; i < seen.length; i += 1) assert.ok(seen[i] >= seen[i - 1], `run ${run}: ${seen[i - 1]} then ${seen[i]}`);
    assert.equal(live.get().data, server, `run ${run} ends on the true value`);
    stop();
  }
});

test("a failed check keeps the last answer, slows down, and recovers", async (context) => {
  context.after(() => mock.timers.reset());
  mock.timers.reset();
  const page = stage();
  let up = true, asked = 0;
  const live = createLive<string>({ every: 4000, env: page.env });
  const stop = live.start(async () => { asked += 1; if (!up) throw new ApiError("lost"); return "orders"; });
  await settle();
  assert.deepEqual(live.get(), { data: "orders", failure: null, at: 1_000_000 });
  up = false; asked = 0;
  await page.pass(600_000, 1000);
  assert.equal(live.get().data, "orders");
  assert.equal(live.get().at, 1_000_000);
  assert.ok(live.get().failure);
  assert.ok(asked >= 8 && asked <= 20, `${asked} checks in ten minutes of failure`);
  up = true;
  await page.look(true);
  assert.equal(live.get().failure, null);
  asked = 0;
  await page.pass(40_000, 1000);
  assert.equal(asked, 10);
  stop();
  await page.pass(60_000, 1000);
  assert.equal(asked, 10);
});

test("it rests while hidden, checks at once when shown, and stops when access has ended", async (context) => {
  context.after(() => mock.timers.reset());
  mock.timers.reset();
  const page = stage();
  let asked = 0, status = 200;
  const live = createLive<number>({ every: 3000, env: page.env });
  const stop = live.start(async () => { asked += 1; if (status !== 200) throw new ApiError("no", { status }); return asked; });
  await settle();
  await page.look(false);
  await page.pass(300_000, 1000);
  assert.equal(asked, 1);
  await page.look(true);
  assert.equal(asked, 2);
  for (const ended of [401, 403]) {
    status = ended;
    await page.pass(4000, 1000);
    const counted: number = asked;
    await page.pass(300_000, 1000);
    assert.equal(asked, counted, `${ended} stops the checks`);
    // Signed in again in another tab: coming back to this one is enough.
    status = 200;
    await page.look(true);
    assert.equal(live.get().failure, null);
  }
  stop();
});

test("an answer for one key cannot reach another, and a first answer from the server is used", async (context) => {
  context.after(() => mock.timers.reset());
  mock.timers.reset();
  const page = stage();
  const first = createLive<string>({ every: 1000, env: page.env });
  const stop = first.start(() => later(500, () => "outlet one"));
  stop();
  const second = createLive<string>({ every: 1000, initial: "outlet two", env: page.env });
  let asked = 0;
  const end = second.start(async () => { asked += 1; return "outlet two, newer"; });
  assert.equal(asked, 0);
  await page.pass(2000);
  assert.equal(first.get().data, undefined);
  assert.equal(second.get().data, "outlet two, newer");
  end();
});

test("an answer from long ago is checked at once when its page comes back", async (context) => {
  context.after(() => mock.timers.reset());
  mock.timers.reset();
  const page = stage();
  let asked = 0;
  const live = createLive<string>({ every: 5000, initial: "then", env: page.env });
  const read = async () => { asked += 1; return "now"; };
  live.start(read)();
  await page.pass(4000);
  live.start(read)();
  assert.equal(asked, 0);
  await page.pass(60_000, 1000);
  const stop = live.start(read);
  await settle();
  assert.equal(asked, 1);
  assert.equal(live.get().data, "now");
  stop();
  // Page one of a list, opened again after page two, brings the time it was first read with it.
  const again = createLive<string>({ every: 5000, initial: "then", at: 1_000_000, env: page.env });
  again.start(read)();
  assert.equal(asked, 2);
});

test("request ids are valid, differ, and are made without https", (context) => {
  // On a plain http address a browser has no crypto.randomUUID.
  context.mock.method(crypto, "randomUUID", () => { throw new Error("not on http"); });
  const ids = Array.from({ length: 2000 }, () => newId());
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(createRequestId().of("order"), /^[0-9a-f-]{36}$/);
});

test("a request id follows its contents", () => {
  let made = 0;
  const request = createRequestId(() => `id-${++made}`);
  const order = { items: [{ id: "a", quantity: 1 }], note: "" };
  assert.equal(request.of(order), "id-1");
  assert.equal(request.of(structuredClone(order)), "id-1");
  assert.equal(request.of({ ...order, note: "no ice" }), "id-2");
  assert.equal(request.of(order), "id-3");
  request.done();
  assert.equal(request.of(order), "id-4");
});
