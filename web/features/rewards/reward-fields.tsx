"use client";

import { useState } from "react";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { problem, rupeeProblem } from "@/features/owner/manage";
import type { Reward } from "@/lib/api";
import { limit } from "@/lib/validation/typed";

const items = [
  "Cookie", "Cappuccino", "Premium coffee", "Espresso", "Latte", "Cold coffee",
  "Tea", "Hot chocolate", "Sandwich", "Muffin", "Pastry", "Brownie", "Croissant", "Lemonade",
];

export type RewardProblems = { item?: string; size?: string; cost?: string; minimum?: string };

/** Submits with its form as `item`, `size`, `cost` and `minimum`. Check them with `rewardProblems`. */
export function RewardFields({ reward, problems = {} }: { reward?: Reward; problems?: RewardProblems }) {
  const [item, setItem] = useState<string | undefined>(reward?.item);
  const [size, setSize] = useState(reward?.size ?? "");
  const [cost, setCost] = useState<number | null>(reward?.cost ?? null);
  const [minimum, setMinimum] = useState<number | null>(reward ? reward.minimum / 100 : null);
  return (
    <>
      <Selector label="Item" isRequired htmlName="item" width="100%" value={item} options={reward && !items.includes(reward.item) ? [reward.item, ...items] : items} placeholder="Select a food or drink" status={problem(problems.item)} onChange={(value) => setItem(value ?? undefined)} />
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
export function rewardParams(cafe: string, form: FormData, reward?: Reward) {
  const wrong = Object.values(rewardProblems(form)).find(Boolean);
  if (wrong) throw new Error(wrong);
  return {
    c: cafe,
    op: "save",
    target: reward?.id ?? null,
    item_name: field(form, "item"),
    serving: field(form, "size"),
    price: Number(form.get("cost")),
    min_paise: Math.round(Number(form.get("minimum")) * 100),
  };
}
