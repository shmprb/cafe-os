"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Store } from "lucide-react";
import { call, type Outlet } from "@/lib/api";
import { ReceiptMode } from "./receipt-mode";

export function OutletPanel({ cafe, outlets }: { cafe: string; outlets: Outlet[] }) {
  const [editing, setEditing] = useState<Outlet | null>();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setStatus("");
    setError("");
    try {
      await call("cafe_manage_team", {
        c: cafe,
        op: editing ? "edit_outlet" : "add_outlet",
        target: editing?.id ?? null,
        outlet_name: String(form.get("outlet_name")).trim(),
        mode: form.get("mode"),
        enabled: form.get("state") !== "inactive",
      });
      setStatus(editing ? "Outlet updated." : "Outlet added.");
      setEditing(undefined);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="stack">
      {status && <p className="notice" role="status">{status}</p>}
      <div className="row justify-between"><span className="subtle">{outlets.filter((outlet) => outlet.active).length} active outlets</span><button className="button" disabled={pending} onClick={() => { setError(""); setEditing(null); }}><Plus size={17} />Add outlet</button></div>
      {editing !== undefined && (
        <form className="panel stack" key={editing?.id ?? "new"} onSubmit={save}>
          <h2 className="panel-heading">{editing ? "Edit outlet" : "Add an outlet"}</h2>
          <label className="field">Outlet name<input className="control" name="outlet_name" defaultValue={editing?.name} minLength={2} maxLength={100} required /></label>
          <ReceiptMode value={editing?.numbering} />
          {editing && <label className="field">Outlet status<select className="control" name="state" defaultValue={editing.active ? "active" : "inactive"}><option value="active">Active</option><option value="inactive">Inactive</option></select><small>Inactive outlets are unavailable at checkout.</small></label>}
          {error && <p className="notice notice-error" role="alert">{error}</p>}
          <div className="row"><button className="button" disabled={pending}>{pending ? "Saving…" : "Save outlet"}</button><button className="button-secondary" type="button" onClick={() => setEditing(undefined)} disabled={pending}>Cancel</button></div>
        </form>
      )}
      <div className="form-grid">
        {outlets.map((outlet) => (
          <article className="panel stack" key={outlet.id}>
            <div className="row justify-between"><Store size={23} className="text-primary" aria-hidden="true" /><span className={outlet.active ? "pill" : "pill pill-quiet"}>{outlet.active ? "Active" : "Inactive"}</span></div>
            <div><h2 className="panel-heading">{outlet.name}</h2><p className="page-subtitle">{outlet.numbering === "daily" ? "Daily POS receipt numbering" : "Unique POS receipt numbers"}</p></div>
            <button className="button-secondary justify-self-start" aria-label={"Edit " + outlet.name} type="button" disabled={pending} onClick={() => { setError(""); setEditing(outlet); }}>Edit outlet</button>
          </article>
        ))}
      </div>
    </div>
  );
}
