import type { Outlet } from "@/lib/api";

export function ReceiptMode({ value = "unique" }: { value?: Outlet["numbering"] }) {
  return (
    <label className="field">
      POS receipt numbering
      <select className="control" name="mode" defaultValue={value}>
        <option value="unique">Unique numbers</option>
        <option value="daily">Numbers restart each day</option>
      </select>
      <small>Daily numbering uses the receipt date, series and number. Unique numbering uses the receipt number.</small>
    </label>
  );
}
