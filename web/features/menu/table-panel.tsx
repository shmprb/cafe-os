"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Plus, QrCode } from "lucide-react";
import { call, type DiningTable, type Outlet } from "@/lib/api";

function TableQr({ url, label }: { url: string; label: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let stopped = false;
    QRCode.toString(url, { type: "svg", margin: 1, width: 200 })
      .then((markup) => { if (!stopped) setSvg(markup); })
      .catch(() => { if (!stopped) setSvg(""); });
    return () => { stopped = true; };
  }, [url]);
  if (!svg) return <p className="subtle">Generating QR…</p>;
  return <div className="order-qr" aria-label={`QR code for ${label}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function TablePanel({ cafe, outlets, tables, origin }: { cafe: string; outlets: Outlet[]; tables: DiningTable[]; origin: string }) {
  const active = outlets.filter((outlet) => outlet.active);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [label, setLabel] = useState("");
  const [outlet, setOutlet] = useState(active[0]?.id ?? "");
  const [editing, setEditing] = useState<{ id: string; label: string } | null>(null);

  async function run(action: () => Promise<unknown>, message: string) {
    if (pending) return;
    setPending(true);
    setStatus("");
    setError("");
    try {
      await action();
      setStatus(message);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the table. Try again.");
    } finally {
      setPending(false);
    }
  }

  function addTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await call<string>("cafe_manage_table", { c: cafe, op: "add", outlet, label: label.trim() });
      setLabel("");
    }, "Table added. Its QR link is ready.");
  }

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    void run(async () => {
      await call<string>("cafe_manage_table", { c: cafe, op: "edit", target: editing.id, label: editing.label.trim() });
      setEditing(null);
    }, "Table name updated.");
  }

  function toggle(table: DiningTable) {
    void run(() => call<string>("cafe_manage_table", { c: cafe, op: table.active ? "pause" : "resume", target: table.id }), table.active ? "Table paused." : "Table is taking orders again.");
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Table link copied.");
    } catch {
      setError("Select the table link and copy it manually.");
    }
  }

  return (
    <div className="stack">
      {status && <p className="notice" role="status">{status}</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <section className="panel stack">
        <div><h2 className="panel-heading">Add a table</h2><p className="page-subtitle">Each table gets its own QR code. Customers scan it, sign in with their linked email and order from the menu.</p></div>
        {active.length ? (
          <form className="row items-end" onSubmit={addTable}>
            <label className="field">Outlet<select className="control" value={outlet} onChange={(event) => setOutlet(event.target.value)}>{active.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="field">Table name<input className="control" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. Table 1 or Window seat" minLength={1} maxLength={30} required /></label>
            <button className="button" disabled={pending || !outlet}><Plus size={17} aria-hidden="true" />{pending ? "Adding…" : "Add table"}</button>
          </form>
        ) : <p className="subtle">Add an active outlet before adding tables.</p>}
      </section>
      {!tables.length && <div className="panel empty-state"><QrCode size={24} aria-hidden="true" />No tables have been added yet.</div>}
      {outlets.map((outletInfo) => {
        const list = tables.filter((table) => table.outlet_id === outletInfo.id);
        if (!list.length) return null;
        return (
          <section className="stack" key={outletInfo.id}>
            <div><h2 className="panel-heading">{outletInfo.name}</h2><p className="page-subtitle">{list.length} table{list.length === 1 ? "" : "s"}</p></div>
            <div className="order-table-list">
              {list.map((table) => {
                const url = `${origin}/my/order?t=${table.token}`;
                return (
                  <article className="order-table-card" key={table.id}>
                    <div className="row justify-between"><strong>{table.label}</strong><span className={table.active ? "pill" : "pill pill-quiet"}>{table.active ? "Active" : "Paused"}</span></div>
                    {table.active && <TableQr url={url} label={table.label} />}
                    {editing?.id === table.id ? (
                      <form className="stack" onSubmit={saveName}>
                        <input className="control" aria-label="Table name" value={editing.label} onChange={(event) => setEditing({ ...editing, label: event.target.value })} minLength={1} maxLength={30} required />
                        <div className="row"><button className="button-secondary" disabled={pending}>{pending ? "Saving…" : "Save name"}</button><button className="button-secondary" type="button" disabled={pending} onClick={() => setEditing(null)}>Cancel</button></div>
                      </form>
                    ) : (
                      <>
                        <div className="row">
                          <input className="control order-link" aria-label={`Order link for ${table.label}`} readOnly value={url} onFocus={(event) => event.target.select()} />
                          <button className="button-secondary" type="button" onClick={() => void copy(url)}>Copy</button>
                        </div>
                        <div className="order-actions">
                          <button className="button-secondary" type="button" disabled={pending} onClick={() => setEditing({ id: table.id, label: table.label })}>Rename</button>
                          <button className="button-secondary" type="button" disabled={pending} onClick={() => toggle(table)}>{table.active ? "Pause" : "Resume"}</button>
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
