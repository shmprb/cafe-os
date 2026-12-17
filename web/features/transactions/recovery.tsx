"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { LifeBuoy, ReceiptText, RefreshCw } from "lucide-react";
import { call, type Claim, type Outlet, type Sale } from "@/lib/api";
import { Empty, FlowHeader, Notice, PanelTitle, ReceiptFields, Status } from "@/components/loyalty/ui";
import { dateTime, dateIST, message, money } from "@/components/loyalty/format";

export function Recovery({ cafe, outlets }: { cafe: string; outlets: Outlet[] }) {
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let stopped = false;
    void call<Claim[]>("cafe_recovery", { c: cafe }).then(
      (rows) => { if (!stopped) setClaims(rows); },
      (failure) => { if (!stopped) setError(message(failure)); },
    );
    return () => { stopped = true; };
  }, [cafe, version]);

  function refresh() {
    setError("");
    setVersion((current) => current + 1);
  }

  return <div className="loyal-view">
    <FlowHeader title="Recovery" description="Resolve approvals that were left open when a loyalty checkout was interrupted."><button className="loyal-btn-alt" onClick={refresh}><RefreshCw size={16} />Refresh</button></FlowHeader>
    <div className="loyal-stack">
      {error && <Notice>{error}</Notice>}
      {notice && <Notice tone="good">{notice}</Notice>}
      {!claims && !error && <p role="status" className="loyal-muted">Loading approved rewards…</p>}
      {claims?.length === 0 && <Empty icon={LifeBuoy} title="No approved rewards to resolve" description="When a reward is approved but checkout is incomplete, its reservation appears here." />}
      {claims?.map((claim) => <RecoveryCard key={claim.id} claim={claim} daily={outlets.some((outlet) => outlet.id === claim.o && outlet.numbering === "daily")} done={(feedback) => {
        setClaims((current) => current?.filter((item) => item.id !== claim.id) ?? current);
        setNotice(feedback);
        refresh();
      }} />)}
    </div>
  </div>;
}

type ReceiptArgs = { c: string; o: string; customer: string; req: string; receipt_no: string; amount: number; rule: string; claim: string; series?: string; business_day?: string };

function RecoveryCard({ claim, daily, done }: { claim: Claim; daily: boolean; done: (feedback: string) => void }) {
  const [mode, setMode] = useState<"save" | "release" | "">("");
  const [receipt, setReceipt] = useState("");
  const [series, setSeries] = useState("");
  const [date, setDate] = useState(() => dateIST(new Date(claim.at)));
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);
  const saved = useRef<ReceiptArgs | null>(null);

  async function resolve(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !checked || (mode === "release" ? !reason.trim() : !receipt.trim() || Boolean(claim.original))) return;
    if (mode === "save" && daily && (!date || !/^[A-Z0-9_-]{1,20}$/.test(series))) {
      setError("Enter the POS business date and receipt series.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (mode === "release") {
        let status;
        try {
          status = await call<Claim>("cafe_claim", { claim: claim.id, op: "release", reason: reason.trim() });
        } catch (failure) {
          status = await call<Claim>("cafe_claim", { claim: claim.id, op: "status" }).catch(() => null);
          if (status?.status !== "released") throw failure;
        }
        done(`Released the ${claim.cost}-point reservation for ${claim.name}.`);
      }
      if (mode === "save") {
        const args = saved.current ?? {
          c: claim.c, o: claim.o, customer: claim.customer, req: crypto.randomUUID(), receipt_no: receipt.trim(), amount: claim.amount, rule: claim.rule, claim: claim.id,
          ...(daily ? { series, business_day: date } : {}),
        };
        saved.current = args;
        let sale;
        try {
          sale = await call<Sale>("cafe_record_loyalty_sale", args);
        } catch (failure) {
          try {
            sale = await call<Sale | null>("cafe_result", { c: claim.c, req: args.req });
            setUncertain(false);
          } catch {
            setUncertain(true);
            throw new Error("The receipt status is unknown. Retry the same details to check safely.");
          }
          if (!sale) throw failure;
        }
        done(`Receipt ${sale.receipt} saved for ${sale.name}.`);
      }
    } catch (failure) {
      setError(message(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function change(setter: (value: string) => void, value: string) {
    saved.current = null;
    setter(value);
  }

  return <section className="loyal-panel loyal-form">
    <PanelTitle icon={ReceiptText} title={claim.item}>{claim.name} · {claim.outlet} · {dateTime(claim.at)} (IST)</PanelTitle>
    <div className="loyal-detail">
      <dl><div><dt>Status</dt><dd><Status status={claim.status} /></dd></div><div><dt>Reserved</dt><dd>{claim.cost} points</dd></div><div><dt>Paid subtotal</dt><dd>{money(claim.amount)}</dd></div><div><dt>Approval</dt><dd>{claim.original ? "Customer correction" : "Checkout"}</dd></div></dl>
      {error && <Notice>{error}</Notice>}
      {!mode && <div className="loyal-actions">
        {claim.original ? <Link className="loyal-btn" href={`/protected/transactions?sale=${claim.original}&claim=${claim.id}`}>Open original receipt</Link> : <button className="loyal-btn" onClick={() => setMode("save")}>Complete with POS receipt</button>}
        <button className="loyal-btn-alt" onClick={() => setMode("release")}>Release reserved points</button>
      </div>}
      {mode && <form method="post" className="loyal-form" onSubmit={resolve}>
        {mode === "save" ? <ReceiptFields daily={daily} date={date} receipt={receipt} series={series} onDate={(value) => change(setDate, value)} onReceipt={(value) => change(setReceipt, value)} onSeries={(value) => change(setSeries, value)} disabled={busy || uncertain} />
          : <label className="loyal-field">Reason for release<textarea className="loyal-input" value={reason} maxLength={240} required onChange={(event) => setReason(event.target.value)} disabled={busy} /></label>}
        <label className="loyal-check"><input type="checkbox" required checked={checked} onChange={(event) => setChecked(event.target.checked)} disabled={busy} />{mode === "save" ? "I verified this POS receipt includes the approved free item." : "I checked the POS and verified the reward can be released."}</label>
        <div className="loyal-actions"><button className={mode === "save" ? "loyal-btn" : "loyal-btn-danger"} disabled={busy}>{busy ? "Saving…" : mode === "release" ? "Confirm release" : uncertain ? "Retry same receipt" : "Save loyalty sale"}</button><button type="button" className="loyal-btn-alt" disabled={busy || uncertain} onClick={() => { setMode(""); setChecked(false); setError(""); }}>Cancel</button></div>
      </form>}
    </div>
  </section>;
}
