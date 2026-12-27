import { expect, test, type Page } from "@playwright/test";
import { buyer } from "./buyer";
import { rows, secondStep, signIn } from "./support/people";

/*
 * A guest eats once and gets points once. The till prints its own number, so the same meal can be marked as paid in Orders
 * and also be entered in Checkout, in either order. The screens have to ask, and the second of the two must not earn again.
 */

type Buyer = Awaited<ReturnType<typeof buyer>>;

/** Places an order the way staff do, from the page that is signed in. */
async function place(page: Page, person: Buyer) {
  const [outlet] = await rows("select id from public.outlets where organisation_id=$1", [person.cafe]);
  const [dish] = await rows("select id from public.menu_items where organisation_id=$1 and name='Americano'", [person.cafe]);
  const [table] = await rows("select id from public.dining_tables where organisation_id=$1", [person.cafe]);
  return page.evaluate(async ({ c, o, customer, item, table_id }) => {
    const reply = await fetch("/api/cafe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "cafe_staff_order_create", params: { c, o, customer, table_id, items: [{ id: item, quantity: 3 }], req: crypto.randomUUID() } }) });
    const { data, error } = await reply.json();
    if (error) throw new Error(error);
    return data.number as string;
  }, { c: person.cafe, o: outlet.id, customer: person.id, item: dish.id, table_id: table.id });
}
const points = async (person: Buyer) => (await rows("select (cafe_private.balance($1,$2)->>'pending')::int as pending", [person.cafe, person.id]))[0].pending as number;
const bills = async (person: Buyer) => (await rows("select receipt from public.loyalty_sales where organisation_id=$1 and customer_id=$2 and receipt not like 'START-%' order by recorded_at", [person.cafe, person.id])).map(({ receipt }) => receipt as string);
const question = (page: Page) => page.getByRole("group", { name: /Is this bill for an order/ });

async function find(page: Page, person: Buyer) {
  await page.getByLabel("Mobile number").fill(person.phone.slice(3));
  await page.getByRole("button", { name: "Find customer" }).click();
  await expect(page.getByRole("heading", { name: person.name })).toBeVisible();
}
async function enter(page: Page, amount: string, receipt: string) {
  await page.getByLabel("Paid subtotal").fill(amount);
  await page.getByLabel("POS receipt number").fill(receipt);
  await page.getByRole("button", { name: "Save loyalty sale" }).click();
}

test("one meal earns once, whether its bill or its order is recorded first", async ({ page }) => {
  const person = await buyer(true);
  const start = await points(person);
  await signIn(page, "/auth/login?next=%2Fprotected%2Fcheckout", person.staffEmail);
  await expect(page.getByLabel("Mobile number")).toBeVisible();

  await test.step("nobody without an order is asked", async () => {
    await find(page, person);
    await page.waitForResponse((reply) => reply.request().postData()?.includes("cafe_bill_orders") ?? false).catch(() => null);
    await expect(question(page)).toHaveCount(0);
    await page.reload();
  });

  const first = await test.step("a bill entered in Checkout pays the order it is for", async () => {
    const number = await place(page, person);
    await find(page, person);
    await expect(question(page).getByRole("checkbox", { name: new RegExp(number) })).toBeVisible();
    await enter(page, "228.57", "TILL-1");
    await expect(page.getByRole("main").getByText("Tick the orders on this bill, or say that it is another bill.")).toBeVisible();
    await expect(question(page).getByRole("checkbox").first()).toBeFocused();
    expect(await bills(person)).toEqual([]);
    await question(page).getByRole("checkbox", { name: new RegExp(number) }).check();
    await page.getByRole("button", { name: "Save loyalty sale" }).click();
    await expect(page.getByText("Loyalty recorded")).toBeVisible();
    await expect(page.getByLabel("Saved sale").getByText(number)).toBeVisible();
    expect(await points(person)).toBe(start + 22);
    await page.goto("/protected/orders");
    // Paid, but the kitchen has not served it yet.
    const ticket = page.locator("[data-order]").filter({ hasText: number });
    await expect(ticket.getByText("22 points for bill TILL-1")).toBeVisible();
    await expect(ticket.getByRole("button", { name: "Mark as paid" })).toHaveCount(0);
    return number;
  });

  const second = await test.step("an order marked as paid is not counted again when its bill is entered", async () => {
    const number = await place(page, person);
    const ticket = page.locator("[data-order]").filter({ hasText: number });
    await ticket.getByRole("button", { name: "Mark as paid" }).click();
    // The bill of the last round belongs to the last order, so nothing is asked.
    await expect(ticket.getByText(/\d+ points added/)).toBeVisible();
    const earned = await points(person);
    expect(earned).toBeGreaterThan(start + 22);
    await page.goto("/protected/checkout");
    await find(page, person);
    await expect(question(page).getByRole("checkbox", { name: new RegExp(first) })).toHaveCount(0);
    await question(page).getByRole("checkbox", { name: new RegExp(number) }).check();
    await expect(page.getByText("This bill is already counted")).toBeVisible();
    await expect(page.getByLabel("Paid subtotal")).toHaveCount(0);
    await page.getByRole("button", { name: "Start next sale" }).click();
    await expect(page.getByLabel("Mobile number")).toBeFocused();
    expect(await points(person)).toBe(earned);
    return number;
  });

  await test.step("another bill of the same guest is saved, and then pays an order typed after it", async () => {
    await find(page, person);
    await expect(question(page).getByRole("checkbox", { name: new RegExp(second) })).toBeVisible();
    await question(page).getByRole("checkbox", { name: "No, this is another bill" }).check();
    await enter(page, "200", "TILL-2");
    await expect(page.getByText("Loyalty recorded")).toBeVisible();
    const earned = await points(person);
    const number = await place(page, person);
    await page.goto("/protected/orders");
    const ticket = page.locator("[data-order]").filter({ hasText: number });
    await ticket.getByRole("button", { name: "Mark as paid" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Is this already entered in Checkout?")).toBeVisible();
    await dialog.getByRole("button", { name: "Mark as paid" }).click();
    await expect(dialog.locator("form").getByText("Choose the bill, or say that it is not there.")).toBeVisible();
    await dialog.getByRole("radio", { name: /TILL-2/ }).check();
    await dialog.getByRole("button", { name: "Mark as paid" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(ticket.getByText("20 points for bill TILL-2")).toBeVisible();
    expect(await points(person)).toBe(earned);
  });

  await test.step("an order that arrives while the bill is typed is asked about, and nothing typed is lost", async () => {
    await page.goto("/protected/checkout");
    await find(page, person);
    await question(page).getByRole("checkbox", { name: "No, this is another bill" }).check();
    await page.getByLabel("Paid subtotal").fill("240");
    await page.getByLabel("POS receipt number").fill("TILL-3");
    const number = await place(page, person);
    const before = await points(person);
    await page.getByRole("button", { name: "Save loyalty sale" }).click();
    await expect(page.getByText(/Nothing was saved yet/)).toBeVisible();
    await expect(page.getByLabel("Paid subtotal")).toHaveValue("240");
    await expect(page.getByLabel("POS receipt number")).toHaveValue("TILL-3");
    await question(page).getByRole("checkbox", { name: new RegExp(number) }).check();
    await page.getByRole("button", { name: "Save loyalty sale" }).click();
    await expect(page.getByText("Loyalty recorded")).toBeVisible();
    expect(await points(person)).toBe(before + 24);
    expect(await rows("select status, payment_status from public.orders where order_number=$1", [number])).toEqual([{ status: "received", payment_status: "paid" }]);
  });
  expect(await bills(person)).toEqual(["TILL-1", second, "TILL-2", "TILL-3"]);
});

test("an owner finishing a reward in Recovery is asked too, and the bill then pays the order", async ({ page }) => {
  const person = await buyer(true);
  await rows("update public.organisation_memberships set role='owner' where organisation_id=$1 and user_id=$2", [person.cafe, person.staffId]);
  await signIn(page, "/auth/login?next=%2Fprotected%2Fowner%2Frecovery", person.staffEmail);
  await secondStep(page);
  await expect(page.getByRole("heading", { name: "Nothing to settle" })).toBeVisible();
  const open = await place(page, person);
  // The guest approved a coffee on a bill of ₹300, and the checkout stopped before its receipt was saved.
  await rows(`insert into cafe_private.reward_requests(organisation_id,outlet_id,customer_id,creator,request_id,rule_id,reward_version,amount,status)
    select g.id,(select id from public.outlets where organisation_id=g.id),$2,$3,gen_random_uuid(),g.rule_id,w.current_version,30000,'approved'
    from public.organisations g join public.loyalty_rewards w on w.organisation_id=g.id join public.loyalty_reward_versions v on v.id=w.current_version
    where g.id=$1 and v.minimum<=30000 order by v.cost desc limit 1`, [person.cafe, person.id, person.staffId]);
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.getByRole("button", { name: "Enter POS receipt" }).click();
  await expect(question(page).getByRole("checkbox", { name: new RegExp(open) })).toBeVisible();
  await page.getByLabel("POS receipt number").fill("TILL-9");
  await page.getByRole("checkbox", { name: /I checked that this POS receipt/ }).check();
  await page.getByRole("button", { name: "Save receipt" }).click();
  await expect(page.getByRole("main").getByText("Tick the orders on this bill, or say that it is another bill.")).toBeVisible();
  expect(await bills(person)).toEqual([]);
  await question(page).getByRole("checkbox", { name: new RegExp(open) }).check();
  await page.getByRole("button", { name: "Save receipt" }).click();
  await expect(page.getByText(/Receipt TILL-9 saved for/).first()).toBeVisible();
  expect(await bills(person)).toEqual(["TILL-9"]);
  expect(await rows("select payment_status from public.orders where order_number=$1", [open])).toEqual([{ payment_status: "paid" }]);
  await page.goto("/protected/owner/activity");
  await expect(page.getByText(`marked order ${open} as paid on bill TILL-9`).first()).toBeVisible();
});
