import assert from "node:assert/strict";
import { randomUUID as id } from "node:crypto";

// Two people act at the same moment. Each pair runs on separate connections, so only the database can settle it.
export async function testOrders(db, rpc, { c, outlet, owner, staff, buyer, person }) {
  // One owner presses save twice at the same moment, for each kind of thing that can be added.
  const other = await owner.second();
  const twice = async (name, values) => {
    const sent = [...values, id()];
    const [one, two] = await Promise.all([rpc(owner, name, sent), rpc(other, name, sent)]);
    assert.equal(one, two, name);
    return one;
  };
  let dish, table;
  try {
    for (let round = 0; round < 10; round++) dish = await twice("menu_manage", [c, "save", null, "Soup", "", "Food", 10000, true]);
    table = await twice("manage_table", [c, "add", null, outlet, "Window"]);
    await twice("reward", [c, "save", null, "Tea", "Regular", 900, 30000]);
    await twice("manage_team", [c, "add_outlet", null, null, "Twice", "daily", true]);
  } finally {
    await other.end();
  }
  const { rows: [added] } = await db.query(`select
    (select count(*)::int from public.menu_items where organisation_id=$1 and name='Soup') dishes,
    (select count(*)::int from public.dining_tables where organisation_id=$1) tables,
    (select count(*)::int from public.loyalty_rewards w join public.loyalty_reward_versions v on v.id=w.current_version where w.organisation_id=$1 and v.item='Tea') teas,
    (select count(*)::int from public.outlets where organisation_id=$1 and name='Twice') outlets`, [c]);
  assert.deepEqual(added, { dishes: 10, tables: 1, teas: 1, outlets: 1 });
  const { token } = (await rpc(owner, "tables", [c])).find((t) => t.id === table);
  const basket = JSON.stringify([{ id: dish, quantity: 1 }]);
  // Still open: neither cancelled, nor both served and paid.
  const orders = async () => (await rpc(staff, "orders", [c, outlet])).filter((o) => o.status !== "cancelled" && !(o.status === "served" && o.payment === "paid"));
  const won = (results) => results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  const why = (results) => results.filter((r) => r.status === "rejected").map((r) => r.reason.message);

  const twin = [c, outlet, null, person, basket, null, id()];
  const [first, again] = await Promise.all([
    rpc(staff, "staff_order_create", twin),
    rpc(staff, "staff_order_create", twin),
  ]);
  assert.equal(first.id, again.id);
  // The same id from someone else, sent while the first is still being saved.
  const shared = id();
  const clash = await Promise.allSettled([
    rpc(owner, "staff_order_create", [...twin.slice(0, 6), shared]),
    rpc(staff, "staff_order_create", [...twin.slice(0, 6), shared]),
  ]);
  assert.equal(won(clash).length, 1);
  assert.match(why(clash)[0], /REQUEST_CONFLICT/);

  // Two phones signed in as one customer race for the last place under the limit.
  const phone = await buyer.second();
  try {
    for (let n = (await orders()).length; n < 9; n++) await rpc(buyer.client, "order_place", [token, basket, null, id()]);
    const race = await Promise.allSettled([
      rpc(buyer.client, "order_place", [token, basket, null, id()]),
      rpc(phone, "order_place", [token, basket, null, id()]),
    ]);
    assert.equal(won(race).length, 1);
    assert.match(why(race)[0], /10 open orders/);
  } finally {
    await phone.end();
  }

  // Two members of staff mark one order paid.
  const paid = await Promise.all([
    rpc(owner, "order_update", [first.id, "mark_paid"]),
    rpc(staff, "order_update", [first.id, "mark_paid"]),
  ]);
  assert.deepEqual(paid.map((o) => [o.earned, o.points]), [[10, "added"], [10, "added"]]);
  const { rows } = await db.query("select 1 from public.loyalty_receipts where number=$1", [first.number]);
  assert.equal(rows.length, 1);

  // One tab enters the till's bill in Checkout while another marks the order paid. The meal earns once, whoever is first.
  const { rows: [{ rule_id: rule }] } = await db.query("select rule_id from public.organisations where id=$1", [c]);
  const answered = async () => (await rpc(owner, "bill_orders", [c, outlet, person])).map((o) => o.id);
  const earned = async () => (await db.query("select coalesce(sum(delta),0)::int points from public.loyalty_ledger where organisation_id=$1 and customer_id=$2", [c, person])).rows[0].points;
  for (let round = 0; round < 16; round++) {
    const seen = await answered();
    const order = await rpc(staff, "staff_order_create", [c, outlet, null, person, basket, null, id()]);
    await rpc(owner, "find_loyalty_customer", [c, outlet, "+919820011119"]);
    const before = await earned();
    const till = () => rpc(owner, "record_loyalty_sale", [c, outlet, person, id(), "RACE-" + round, 10000, rule, null, "TILL1", "2026-01-01", [order.id], seen]);
    const pay = () => rpc(staff, "order_update", [order.id, "mark_paid", null, null, order.bills.map((b) => b.id)]);
    // The first two rounds go one after the other, so that each side is first once. The rest are left to chance.
    const [one, two] = round % 2 ? [till, pay] : [pay, till];
    const both = round < 2 ? [...await Promise.allSettled([one()]), ...await Promise.allSettled([two()])] : await Promise.allSettled([one(), two()]);
    const [entered, paid] = round % 2 ? both : both.toReversed();
    if (round < 2) assert.equal(entered.status, round ? "fulfilled" : "rejected");
    assert.equal(paid.status, "fulfilled", paid.reason?.message);
    assert.equal(await earned(), before + 10);
    if (entered.status === "rejected") assert.match(entered.reason.message, /CHECK_ORDERS/);
    assert.equal(paid.value.bill === null, entered.status === "rejected");
  }

  // The owner closes the outlet while an order is being placed there. Never both.
  for (const o of await orders()) {
    if (o.payment === "unpaid") await rpc(staff, "order_update", [o.id, "cancel", "Test"]);
    else for (const step of ["start_preparing", "mark_ready", "mark_served"]) await rpc(staff, "order_update", [o.id, step]);
  }
  const close = (open) => rpc(owner, "manage_team", [c, "edit_outlet", outlet, null, "B", "daily", open]);
  for (let round = 0; round < 12; round++) {
    const place = () => rpc(buyer.client, "order_place", [token, basket, null, id()]);
    const both = await Promise.allSettled(round % 2 ? [close(false), place()] : [place(), close(false)]);
    assert.equal(won(both).length, 1, why(both).join());
    const { rows: [state] } = await db.query(
      "select o.active,(select count(*)::int from public.orders x where x.outlet_id=o.id and x.unsettled) open from public.outlets o where o.id=$1",
      [outlet],
    );
    assert.deepEqual(state, state.active ? { active: true, open: 1 } : { active: false, open: 0 });
    if (!state.active) await close(true);
    for (const o of await orders()) if (o.payment === "unpaid") await rpc(owner, "order_update", [o.id, "cancel", "Test"]);
  }
  console.log("PASS adding a dish, table, reward and outlet twice at once, repeated orders, shared ids, the open order limit, double payment, a bill entered and paid at once and closing an outlet, each from two sessions");
}
