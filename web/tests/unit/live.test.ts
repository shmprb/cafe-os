import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../../lib/api";
import { createAdd, createLive, createRequestId, newId } from "../../lib/live";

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

const lost = () => new ApiError("Connection interrupted.");
const no = () => new ApiError("A table with this name already exists.", { status: 409, code: "P0001" });

test("a new record is never saved twice, whatever is lost and whatever is changed in between, over many random runs", async () => {
  let seed = 11;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const outcomes = { twice: 0, changed: 0 };
  for (let run = 0; run < 4000; run += 1) {
    // The server as the database update made it: it knows a repeat by its id and refuses the id with other contents.
    const requests = new Map<string, { id: string; text: string }>();
    const records = new Map<string, string>();
    let wanted = "";
    const flaky = <T>(work: () => T) => {
      const luck = random();
      if (luck < 0.25) throw lost();
      const answer = work();
      if (luck < 0.6) throw lost();
      return answer;
    };
    const add = async ({ name }: { name: string }, req: string) => flaky(() => {
      const known = requests.get(req);
      if (known) { assert.equal(known.text, name, "the same id with other contents"); outcomes.twice += 1; return known.id; }
      const id = `record ${requests.size}`;
      requests.set(req, { id, text: name });
      records.set(id, name);
      return id;
    });
    const change = async (id: string, { name }: { name: string }) => flaky(() => { assert.ok(records.has(id)); records.set(id, name); outcomes.changed += 1; });
    const form = createAdd();
    for (let press = 0; ; press += 1) {
      if (press === 0 || random() < 0.5) wanted = `dish ${Math.floor(random() * 5)}`;
      try {
        const id = await form.save({ name: wanted }, add, change);
        assert.deepEqual([...records], [[id, wanted]]);
        assert.equal(form.pending, false);
        break;
      } catch (failure) {
        assert.ok(failure instanceof ApiError, String(failure));
        assert.equal(form.pending, true);
        assert.ok(records.size <= 1);
      }
      assert.ok(press < 500);
    }
  }
  assert.ok(outcomes.twice > 500 && outcomes.changed > 500, JSON.stringify(outcomes));
});

test("a clear no ends the try, the end of a sign-in does not, and a new form is a new record", async () => {
  const sent: string[] = [];
  let answer: () => string = () => { throw no(); };
  const add = async (_: object, req: string) => { sent.push(req); return answer(); };
  const change = async () => { assert.fail("nothing was changed"); };
  const form = createAdd();
  await assert.rejects(form.save({ a: 1 }, add, change), /already exists/);
  assert.equal(form.pending, false);
  answer = () => { throw lost(); };
  await assert.rejects(form.save({ a: 1 }, add, change));
  assert.notEqual(sent[0], sent[1]);
  answer = () => { throw new ApiError("Your session ended.", { status: 401 }); };
  await assert.rejects(form.save({ a: 1 }, add, change));
  assert.equal(form.pending, true);
  answer = () => "made";
  assert.equal(await form.save({ a: 1 }, add, change), "made");
  assert.equal(sent[1], sent[2]);
  assert.equal(sent[2], sent[3]);
  await form.save({ a: 1 }, add, change);
  assert.notEqual(sent[3], sent[4]);
  answer = () => { throw lost(); };
  await assert.rejects(form.save({ a: 1 }, add, change));
  form.drop();
  answer = () => "other";
  await form.save({ a: 1 }, add, change);
  assert.notEqual(sent[5], sent[6]);
});

test("when only the later change is refused, the record is not added again", async () => {
  const form = createAdd();
  let adds = 0, answer: () => string = () => { throw lost(); };
  const add = async () => { adds += 1; return answer(); };
  await assert.rejects(form.save({ label: "Window" }, add, async () => assert.fail()));
  answer = () => "table";
  await assert.rejects(form.save({ label: "Door" }, add, async () => { throw no(); }), /already exists/);
  assert.equal(form.pending, true);
  const changed: unknown[] = [];
  assert.equal(await form.save({ label: "Terrace" }, add, async (id, contents) => { changed.push(id, contents); }), "table");
  assert.deepEqual(changed, ["table", { label: "Terrace" }]);
  assert.equal(adds, 2);
});

test("changing a new record and then changing it back leaves what the screen shows", async () => {
  const form = createAdd();
  let saved = "", quiet = true;
  const add = async ({ name }: { name: string }) => { if (!saved) saved = name; if (quiet) throw lost(); return "dish"; };
  const change = async (_: string, { name }: { name: string }) => { saved = name; if (quiet) throw lost(); };
  await assert.rejects(form.save({ name: "Soup" }, add, change));
  quiet = false;
  await assert.rejects(form.save({ name: "Stew" }, add, async (id, contents) => { quiet = true; await change(id, contents); }));
  quiet = false;
  await form.save({ name: "Soup" }, add, change);
  assert.equal(saved, "Soup");
});
