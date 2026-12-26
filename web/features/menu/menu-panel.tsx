"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Coffee, Plus } from "lucide-react";
import { call, type MenuItem } from "@/lib/api";
import { money } from "@/components/loyalty/format";

export function MenuPanel({ cafe, items }: { cafe: string; items: MenuItem[] }) {
  const [editing, setEditing] = useState<MenuItem | null>();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const price = Math.round(Number(form.get("price")) * 100);
    if (!Number.isFinite(price) || price < 100 || price > 100000000) {
      setError("Enter a menu price between ₹1 and ₹10,00,000.");
      return;
    }
    setPending(true);
    setStatus("");
    setError("");
    try {
      await call<string>("cafe_menu_manage", {
        c: cafe,
        op: "save",
        target: editing?.id ?? null,
        item_name: String(form.get("name") ?? "").trim(),
        description: String(form.get("description") ?? "").trim(),
        category: String(form.get("category") ?? "Drinks").trim() || "Drinks",
        price,
        enabled: form.get("enabled") === "on",
      });
      setStatus(editing ? "Menu item updated." : "Menu item added.");
      setEditing(undefined);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save this item. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function toggle(item: MenuItem) {
    if (pending) return;
    setPending(true);
    setStatus("");
    setError("");
    try {
      await call<string>("cafe_menu_manage", { c: cafe, op: item.active ? "pause" : "resume", target: item.id });
      setStatus(item.active ? "Menu item paused." : "Menu item is available again.");
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update this item. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="stack">
      {status && <p className="notice" role="status">{status}</p>}
      <div className="row justify-between">
        <div><h2 className="panel-heading">Table ordering menu</h2><p className="page-subtitle">Customers and staff order from these items. Prices are the final menu prices; loyalty uses the paid order total.</p></div>
        <button className="button" disabled={pending} onClick={() => { setError(""); setEditing(null); }}><Plus size={17} aria-hidden="true" />Add item</button>
      </div>
      {editing !== undefined && (
        <form className="panel stack" key={editing?.id ?? "new"} onSubmit={save}>
          <h3 className="panel-heading">{editing ? "Edit menu item" : "Add a menu item"}</h3>
          <div className="form-grid">
            <label className="field">Item name<input className="control" name="name" defaultValue={editing?.name} minLength={1} maxLength={100} required /></label>
            <label className="field">Category<input className="control" name="category" defaultValue={editing?.category ?? "Drinks"} maxLength={40} placeholder="Drinks, Food, Snacks" required /></label>
            <label className="field">Menu price (₹)<input className="control" name="price" type="number" min={1} max={1000000} step={0.01} defaultValue={editing ? editing.price / 100 : undefined} required /></label>
            <label className="field">Description<input className="control" name="description" defaultValue={editing?.description} maxLength={240} placeholder="Optional short description" /></label>
          </div>
          <label className="row"><input type="checkbox" name="enabled" defaultChecked={editing?.active ?? true} /> Available for ordering</label>
          <div className="row"><button className="button" disabled={pending}>{pending ? "Saving…" : "Save item"}</button><button className="button-secondary" type="button" onClick={() => setEditing(undefined)} disabled={pending}>Cancel</button></div>
        </form>
      )}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {!items.length && <div className="panel empty-state"><Coffee size={24} aria-hidden="true" />No menu items have been added yet.</div>}
      <div className="form-grid">
        {items.map((item) => (
          <article className="panel stack" key={item.id}>
            <div className="row justify-between"><span className="pill">{item.category}</span><span className={item.active ? "pill" : "pill pill-quiet"}>{item.active ? "Available" : "Paused"}</span></div>
            <div><h3 className="panel-heading">{item.name}</h3><p className="page-subtitle">{money(item.price)}{item.description ? ` · ${item.description}` : ""}</p></div>
            <div className="row">
              <button className="button-secondary" type="button" disabled={pending} onClick={() => { setError(""); setEditing(item); }}>Edit</button>
              <button className="button-secondary" type="button" disabled={pending} onClick={() => void toggle(item)}>{item.active ? "Pause" : "Resume"}</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
