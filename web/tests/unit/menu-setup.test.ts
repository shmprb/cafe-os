import { test } from "node:test";
import assert from "node:assert/strict";
import { operation } from "../../lib/validation/operations";

test("setup requires a menu image", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const submit = (items: unknown[], photo: string | null) => operation({
    op: "cafe_setup_menu", params: { c: id, req: id, items, photo },
  });
  assert.equal(submit([{ name: "Tea", price: 4000 }], null), null);
  assert.ok(submit([], "/9j/AA=="));
  assert.equal(submit([], null), null);
  assert.equal(submit([], "invalid"), null);
  assert.equal(submit([{ name: "Tea", price: 0 }], null), null);
});
