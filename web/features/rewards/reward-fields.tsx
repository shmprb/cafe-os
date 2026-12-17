import type { Reward } from "@/lib/api";

const items = [
  "Cookie", "Cappuccino", "Premium coffee", "Espresso", "Latte", "Cold coffee",
  "Tea", "Hot chocolate", "Sandwich", "Muffin", "Pastry", "Brownie", "Croissant", "Lemonade",
];

export function RewardFields({ reward }: { reward?: Reward }) {
  return (
    <div className="form-grid">
      <label className="field">
        Menu item
        <select className="control" name="item" defaultValue={reward?.item ?? ""} required>
          <option value="" disabled>Select a food or drink</option>
          {items.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      <label className="field">
        Size or portion
        <input className="control" name="size" placeholder="e.g. Regular" defaultValue={reward?.size} maxLength={30} required />
      </label>
      <label className="field">
        Points cost
        <input className="control" name="cost" type="number" min={1} max={1000000} step={1} defaultValue={reward?.cost} required />
      </label>
      <label className="field">
        Minimum eligible bill (₹)
        <input className="control" name="minimum" type="number" min={0.01} max={1000000} step={0.01} defaultValue={reward ? reward.minimum / 100 : undefined} required />
      </label>
    </div>
  );
}

export function rewardParams(cafe: string, form: FormData, reward?: Reward) {
  return {
    c: cafe,
    op: "save",
    target: reward?.id ?? null,
    item_name: String(form.get("item")),
    serving: String(form.get("size")).trim(),
    price: Number(form.get("cost")),
    min_paise: Math.round(Number(form.get("minimum")) * 100),
  };
}
