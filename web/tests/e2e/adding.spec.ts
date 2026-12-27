import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { loseReplies } from "./support/lost";
import { account, rows, secondStep, signIn } from "./support/people";

/*
 * Whatever an owner adds is saved once, even when the connection drops after every try. The server always gets the
 * request here. Only its replies are lost, which is what used to leave two of the same dish on the menu.
 */

async function owner(ready: boolean) {
  const { email, id } = await account("adder");
  const cafe = randomUUID();
  await rows("insert into public.organisations(id,name,ready) values($1,$2,$3)", [cafe, "Test " + cafe.slice(0, 8), ready]);
  await rows("insert into public.outlets(organisation_id,name) values($1,'Test counter')", [cafe]);
  await rows("insert into public.organisation_memberships(organisation_id,user_id,role) values($1,$2,'owner')", [cafe, id]);
  return { email, cafe };
}

const unsure = (page: Page) => page.getByText("No reply came back, so this may already be saved. Save it again to be sure.");
const said = (page: Page, words: string) => page.getByRole("region", { name: "Notifications" }).getByText(words);
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

test("a dish, reward, table, outlet and campaign are each added once when replies are lost", async ({ page }) => {
  const { email, cafe } = await owner(true);
  await signIn(page, "/auth/login?next=%2Fprotected%2Fowner%2Fmenu", email);
  await secondStep(page);

  await test.step("two lost replies are settled without the owner noticing", async () => {
    const sent = await loseReplies(page, "cafe_menu_manage", 2);
    await press(page, "Add item");
    await page.getByLabel("Item name").fill("Soup");
    await page.getByRole("spinbutton", { name: /Menu price/ }).fill("180");
    await page.getByLabel("Category").fill("Starters");
    await press(page, "Save item");
    await expect(said(page, "Menu item added.")).toBeVisible();
    expect(sent).toHaveLength(3);
    expect(new Set(sent).size).toBe(1);
    expect(await rows("select name from public.menu_items where organisation_id=$1", [cafe])).toEqual([{ name: "Soup" }]);
    await page.unrouteAll();
  });

  await test.step("a dish changed after its reply was lost is still one dish, with the new price", async () => {
    await loseReplies(page, "cafe_menu_manage", 3);
    await press(page, "Add item");
    await page.getByLabel("Item name").fill("Stew");
    await page.getByRole("spinbutton", { name: /Menu price/ }).fill("250");
    await page.getByLabel("Category").fill("Mains");
    await press(page, "Save item");
    await expect(unsure(page)).toBeVisible();
    await page.getByRole("spinbutton", { name: /Menu price/ }).fill("260");
    await press(page, "Save item");
    await expect(said(page, "Menu item added.")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Stew" })).toHaveCount(1);
    expect(await rows("select price_paise::int as price from public.menu_items where organisation_id=$1 and name='Stew'", [cafe])).toEqual([{ price: 26000 }]);
    await page.unrouteAll();
  });

  await test.step("a reward form that was closed too early opens again as it was", async () => {
    await page.goto("/protected/owner/rewards");
    await loseReplies(page, "cafe_reward", 3);
    await press(page, "Add reward");
    await page.getByRole("combobox", { name: "Item" }).click();
    await page.getByRole("option", { name: "Brownie" }).click();
    await page.getByLabel("Size or portion").fill("Regular");
    await page.getByRole("spinbutton", { name: "Cost in points" }).fill("700");
    await page.getByRole("spinbutton", { name: /Minimum bill/ }).fill("300");
    await press(page, "Save reward");
    await expect(unsure(page)).toBeVisible();
    await press(page, "Cancel");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await press(page, "Add reward");
    await expect(unsure(page)).toBeVisible();
    await expect(page.getByLabel("Size or portion")).toHaveValue("Regular");
    await expect(page.getByRole("spinbutton", { name: "Cost in points" })).toHaveValue("700");
    await press(page, "Save reward");
    await expect(said(page, "Reward added.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Rewards, fewest points first" }).getByRole("listitem")).toHaveCount(1);
    expect(await rows("select v.item, v.cost from public.loyalty_reward_versions v where v.organisation_id=$1", [cafe])).toEqual([{ item: "Brownie", cost: 700 }]);
    await page.unrouteAll();
    await press(page, "Add reward");
    await expect(page.getByLabel("Size or portion")).toHaveValue("");
    await press(page, "Cancel");
  });

  await test.step("a table is not told its own name is taken", async () => {
    await page.goto("/protected/owner/tables");
    await loseReplies(page, "cafe_manage_table", 3);
    await press(page, "Add table");
    await page.getByLabel("Table name").fill("Window");
    await press(page, "Save table");
    await expect(unsure(page)).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Outlet" })).toBeDisabled();
    // The list behind the form is read again by itself, so the owner can see that it was saved.
    await expect(page.getByText("1 table", { exact: true })).toBeAttached();
    await press(page, "Save table");
    await expect(said(page, "Table added. Its card is ready to print.")).toBeVisible();
    expect(await rows("select label from public.dining_tables where organisation_id=$1", [cafe])).toEqual([{ label: "Window" }]);
    await page.unrouteAll();
  });

  await test.step("an outlet renamed after its reply was lost is one outlet", async () => {
    await page.goto("/protected/owner/outlets");
    await loseReplies(page, "cafe_manage_team", 3);
    await press(page, "Add outlet");
    await page.getByLabel("Outlet name").fill("Riverside");
    await press(page, "Save outlet");
    await expect(unsure(page)).toBeVisible();
    await page.getByLabel("Outlet name").fill("Lakeside");
    await press(page, "Save outlet");
    await expect(said(page, "Outlet added.")).toBeVisible();
    expect(await rows("select name from public.outlets where organisation_id=$1 order by name", [cafe])).toEqual([{ name: "Lakeside" }, { name: "Test counter" }]);
    await page.unrouteAll();
  });

  await test.step("a campaign changed after its reply was lost is never sent twice", async () => {
    await page.goto("/protected/owner/marketing");
    await expect(page.getByRole("button", { name: "New campaign" }).first()).toBeVisible();
    // Both the first save and the look at the list that follows it get no answer.
    await loseReplies(page, "cafe_marketing", 2);
    await page.getByRole("button", { name: "New campaign" }).first().click();
    await page.getByRole("textbox", { name: "Campaign name" }).fill("Weekend");
    await page.getByRole("textbox", { name: "Message" }).fill("See you on Saturday.");
    await press(page, "Schedule campaign");
    await expect(page.getByText(/Connection interrupted/)).toBeVisible();
    await page.getByRole("textbox", { name: "Campaign name" }).fill("Weekend lunch");
    await press(page, "Schedule campaign");
    await expect(page.getByText("“Weekend” was already saved on an earlier try, without your later changes.")).toBeVisible();
    expect(await rows("select title from cafe_private.campaigns where org=$1", [cafe])).toEqual([{ title: "Weekend" }]);
  });
});

test("setting up a restaurant adds its first reward once when replies are lost", async ({ page }) => {
  const { email, cafe } = await owner(false);
  await signIn(page, "/auth/login?next=%2Fonboarding%3Fkind%3Downer", email);
  await page.getByRole("link", { name: "Continue to two-step verification" }).click();
  await secondStep(page);
  await expect(page.getByRole("heading", { name: "Add your first reward" })).toBeVisible();
  await loseReplies(page, "cafe_reward", 3, ({ op }) => op === "save");
  await page.getByRole("combobox", { name: "Item" }).click();
  await page.getByRole("option", { name: "Tea" }).click();
  await page.getByLabel("Size or portion").fill("Regular");
  await page.getByRole("spinbutton", { name: "Cost in points" }).fill("400");
  await page.getByRole("spinbutton", { name: /Minimum bill/ }).fill("200");
  await press(page, "Save reward");
  await expect(page.getByText(/this step may already be saved/)).toBeVisible();
  await page.getByRole("spinbutton", { name: "Cost in points" }).fill("450");
  await press(page, "Save reward");
  await expect(page.getByRole("heading", { name: "Ready to go live" })).toBeVisible();
  expect(await rows("select v.cost from public.loyalty_rewards w join public.loyalty_reward_versions v on v.id=w.current_version where w.organisation_id=$1", [cafe])).toEqual([{ cost: 450 }]);
  await loseReplies(page, "cafe_reward", 2, ({ op }) => op === "activate");
  await press(page, "Activate loyalty");
  await expect(page).toHaveURL(/\/protected\/owner$/);
});
