"use client";

import { useState } from "react";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { problem, rupeeProblem } from "@/features/owner/manage";
import type { MenuItem, Reward } from "@/lib/api";
import { limit } from "@/lib/validation/typed";

import { money } from "@/components/loyalty/format";
import { Text } from "@astryxdesign/core/Text";

export type RewardProblems = { item?: string; size?: string; cost?: string; minimum?: string };

/** Submits with its form as `item`, `size`, `cost` and `minimum`. Check them with `rewardProblems`. */
export function RewardFields({ reward, problems = {}, menu, photo }: { reward?: Reward; problems?: RewardProblems; menu: MenuItem[]; photo: string | null }) {
  const items = [...new Set(menu.map((entry) => entry.name))];
  if (reward && !items.includes(reward.item)) items.unshift(reward.item);
  const [item, setItem] = useState<string | undefined>(reward?.item);
  const [size, setSize] = useState(reward?.size ?? "");
  const [cost, setCost] = useState<number | null>(reward?.cost ?? null);
  const [minimum, setMinimum] = useState<number | null>(reward ? reward.minimum / 100 : null);
  return (
    <>
      {photo && <details open={!items.length}>
        <summary>View your menu photo</summary>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={"data:image/jpeg;base64," + photo} alt="Uploaded menu" style={{ width: "100%" }} />
      </details>}
      {items.length ? (
        <Selector label="Item" isRequired htmlName="item" width="100%" value={item} options={items} placeholder="Choose from your menu" status={problem(problems.item)} onChange={(value) => setItem(value ?? undefined)} />
      ) : (
        <TextInput label="Item from your menu photo" isRequired htmlName="item" value={item ?? ""} status={problem(problems.item)} onChange={(value) => setItem(limit(value, 100))} />
      )}
      {menu.filter((entry) => entry.name === item).map((entry) => <Text key={entry.id} color="secondary">{entry.category} · {money(entry.price)}</Text>)}
      <TextInput label="Size or portion" isRequired htmlName="size" value={size} placeholder="Regular, Half plate, 250 ml" autoComplete="off" status={problem(problems.size)} onChange={(value) => setSize(limit(value, 30))} />
      <NumberInput label="Cost in points" isRequired isIntegerOnly hasClear htmlName="cost" value={cost} status={problem(problems.cost)} onChange={setCost} onEntryErrorChange={(wrong) => { if (wrong) setCost(null); }} />
      <NumberInput label="Minimum bill before GST (₹)" isRequired hasClear htmlName="minimum" step={0.01} value={minimum} status={problem(problems.minimum)} onChange={setMinimum} onEntryErrorChange={(wrong) => { if (wrong) setMinimum(null); }} />
    </>
  );
}

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const amount = (form: FormData, name: string) => field(form, name) ? Number(field(form, name)) : null;

export function rewardProblems(form: FormData): RewardProblems {
  const cost = amount(form, "cost");
  return {
    item: field(form, "item") ? undefined : "Choose the food or drink customers get.",
    size: field(form, "size") ? undefined : "Enter the size or portion.",
    cost: cost === null || !Number.isInteger(cost) || cost < 1 || cost > 1000000 ? "Enter a whole number from 1 to 10,00,000." : undefined,
    minimum: rupeeProblem(amount(form, "minimum"), "an amount", 0.01, 1000000),
  };
}

/** Throws the first problem, so a reward that breaks a limit is never sent. */
export function rewardParams(cafe: string, form: FormData) {
  const wrong = Object.values(rewardProblems(form)).find(Boolean);
  if (wrong) throw new Error(wrong);
  return {
    c: cafe,
    op: "save",
    item_name: field(form, "item"),
    serving: field(form, "size"),
    price: Number(form.get("cost")),
    min_paise: Math.round(Number(form.get("minimum")) * 100),
  };
}
