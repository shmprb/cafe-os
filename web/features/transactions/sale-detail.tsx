"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { call, type Claim, type Customer, type Sale } from "@/lib/api";
import { Notice, PanelTitle, Status } from "@/components/loyalty/ui";
import { dateTime, interrupted, message, money, phoneNumber } from "@/components/loyalty/format";

export function SaleDetail({ sale, cafe, owner, recoveryClaim, onClose, onComplete }: {
  sale: Sale; cafe: string; owner: boolean; recoveryClaim?: string; onClose: () => void; onComplete: (message: string) => void;
}) {
  const [mode, setMode] = useState<"reverse" | "correct" | "">(recoveryClaim ? "correct" : "");
  const [reason, setReason] = useState("");
  const [phone, setPhone] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [claim, setClaim] = useState<Claim | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const token = useRef<{ payload: string; req: string } | null>(null);
  const [claimDraft, setClaimDraft] = useState<{ customer: string; req: string } | null>(null);
  const claimId = claim?.status === "requested" ? claim.id : !claim ? recoveryClaim : undefined;
  const selectionLocked = Boolean(claimDraft || claim);
  const replacement = claim?.customer ?? customer?.id;

  useEffect(() => {
    if (!claimId || !owner) return;
    let disposed = false;
    let timer: number;
    async function check() {
      try {
        const response = await call<Claim>("cafe_claim", { claim: claimId, op: "status" });
        if (disposed) return;
        if (response.original !== sale.id) {
          setError("This approval is for a different sale.");
          return;
        }
        setClaim((current) => current && current.status !== "requested" ? current : response);
        if (response.status !== "requested") return;
      } catch (failure) {
        if (disposed) return;
        setError(message(failure));
      }
      timer = window.setTimeout(check, 2500);
    }
    void check();
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [claimId, owner, sale.id]);

  async function run(task: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(task);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(message(failure));
    } finally {
      lock.current = false;
      setBusy("");
    }
  }

  function find(event: FormEvent) {
    event.preventDefault();
    const number = phoneNumber(phone);
    if (!number) return setError("Enter a valid 10-digit Indian mobile number.");
    setCustomer(null);
    void run("lookup", async () => {
      const match = await call<Customer | null>("cafe_find_loyalty_customer", { p_cafe: cafe, p_outlet: sale.o, p_phone: number });
      if (!match) throw new Error("No loyalty account matches this mobile number.");
      if (match.id === sale.customer) throw new Error("Choose a different customer from the one on the original receipt.");
      setCustomer(match);
    });
  }

  function requestApproval() {
    if (!customer?.linked || !sale.reward_version || lock.current) return;
    const request = claimDraft ?? { customer: customer.id, req: crypto.randomUUID() };
    setClaimDraft(request);
    void run("request", async () => {
      try {
        const response = await call<Claim>("cafe_request_reward", {
          c: cafe, o: sale.o, ...request, version: sale.reward_version, amount: sale.eligible, rule: sale.rule, original: sale.id,
        });
        setClaim(response);
        setClaimDraft(null);
      } catch (failure) {
        if (!interrupted(failure)) setClaimDraft(null);
        throw failure;
      }
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !reason.trim() || (mode === "correct" && (!replacement || (sale.spent > 0 && claim?.status !== "approved")))) return;
    const key = JSON.stringify([mode, reason.trim(), replacement, claim?.id]);
    const req = token.current?.payload === key ? token.current.req : crypto.randomUUID();
    token.current = { payload: key, req };
    void run(mode, async () => {
      if (mode === "reverse") {
        await call<string>("cafe_reverse_loyalty_sale", { c: cafe, sale: sale.id, reason: reason.trim(), req });
        onComplete(`Receipt ${sale.receipt} reversed. Transaction history shows the reversal.`);
      } else if (mode === "correct" && replacement) {
        await call<Sale>("cafe_correct", { c: cafe, sale: sale.id, reason: reason.trim(), req, customer: replacement, ...(claim?.status === "approved" ? { claim: claim.id } : {}) });
        onComplete(`Receipt ${sale.receipt} reassigned. Transaction history shows the original and the corrected sale.`);
      }
    });
  }

  return <section className="loyal-panel loyal-stack">
    <PanelTitle icon={ReceiptText} title={`Receipt ${sale.receipt}`}>{sale.outlet} · {dateTime(sale.at)} (IST)</PanelTitle>
    <div className="loyal-detail">
      <dl><div><dt>Customer</dt><dd>{sale.name}</dd></div><div><dt>Paid subtotal</dt><dd>{money(sale.eligible)}</dd></div><div><dt>Earned</dt><dd>+{sale.earned} points</dd></div><div><dt>Redeemed</dt><dd>{sale.spent ? `${sale.spent} points · ${sale.item}` : "None"}</dd></div><div><dt>Recorded by</dt><dd>{sale.actor}</dd></div><div><dt>Status</dt><dd><Status status={sale.status} /></dd></div></dl>
      {sale.reason && <p className="loyal-muted">Reason — {sale.reason}</p>}
      {sale.reversed_at && <p className="loyal-muted">Reversal recorded {dateTime(sale.reversed_at)} (IST).</p>}
      {owner && (sale.previous || sale.replacement) && <div className="loyal-actions">{sale.previous && <Link className="loyal-btn-alt" href={`/protected/transactions?sale=${sale.previous}`}>Original transaction</Link>}{sale.replacement && <Link className="loyal-btn-alt" href={`/protected/transactions?sale=${sale.replacement}`}>Corrected transaction</Link>}</div>}
    </div>
    {error && <Notice>{error} {error.includes("two-step") && <Link href="/auth/mfa">Verify sign-in</Link>}</Notice>}
    <div className="loyal-actions">
      {owner && sale.status === "completed" && !mode && <><button className="loyal-btn-alt" onClick={() => setMode("correct")}>Correct customer</button><button className="loyal-btn-danger" onClick={() => setMode("reverse")}>Reverse loyalty</button></>}
      <button className="loyal-btn-alt" disabled={Boolean(busy)} onClick={onClose}>Close details</button>
    </div>
    {owner && sale.status === "completed" && mode && <div className="loyal-detail">
      <h3>{mode === "reverse" ? "Reverse loyalty on this receipt" : "Reassign this receipt to the correct customer"}</h3>
      <p className="loyal-muted">{mode === "reverse" ? "Review the original POS receipt first. This updates the loyalty ledger and preserves the recorded receipt." : "The original transaction stays in history. Redeemed sales need a fresh approval from the replacement customer."}</p>
      {mode === "correct" && !recoveryClaim && <form method="post" className="loyal-search" onSubmit={find}>
        <label className="loyal-field">Replacement customer mobile<input type="tel" className="loyal-input" value={phone} onChange={(event) => { setPhone(event.target.value); setCustomer(null); }} required disabled={Boolean(busy) || selectionLocked} /></label>
        <button className="loyal-btn-alt" disabled={Boolean(busy) || selectionLocked}>{busy === "lookup" ? "Searching…" : "Find customer"}</button>
      </form>}
      {mode === "correct" && (customer || claim) && <p><strong>{claim?.name ?? customer?.name}</strong>{customer && <> · Mobile ending {customer.last4}</>}</p>}
      {mode === "correct" && customer && sale.spent > 0 && !claim && <div className="loyal-actions">
        {customer.linked ? <button className="loyal-btn-alt" disabled={Boolean(busy)} onClick={requestApproval}>{busy === "request" ? "Requesting…" : claimDraft ? "Retry same approval request" : "Request new approval"}</button> : <Notice tone="info">The replacement customer needs to link their portal before approving this reward.</Notice>}
      </div>}
      {mode === "correct" && claim && <div className="loyal-actions">
        <Status status={claim.status} />
        {claim.status === "requested" && <>
          <span className="loyal-muted">Expires {dateTime(claim.expires)} (IST)</span>
          <button className="loyal-btn-alt" disabled={Boolean(busy)} onClick={() => void run("cancel", async () => setClaim(await call<Claim>("cafe_claim", { claim: claim.id, op: "cancel" })))}>Cancel approval</button>
        </>}
        {!recoveryClaim && !["requested", "approved"].includes(claim.status) && <button className="loyal-btn-alt" onClick={() => { setClaim(null); setClaimDraft(null); }}>Choose again</button>}
      </div>}
      <form method="post" className="loyal-form" onSubmit={submit}>
        <label className="loyal-field">Reason<textarea required className="loyal-input" maxLength={240} value={reason} onChange={(event) => setReason(event.target.value)} disabled={Boolean(busy)} /></label>
        <div className="loyal-actions">
          <button className={mode === "reverse" ? "loyal-btn-danger" : "loyal-btn"} disabled={Boolean(busy) || !reason.trim() || (mode === "correct" && (!replacement || (sale.spent > 0 && claim?.status !== "approved")))}>{busy === mode ? "Saving…" : mode === "reverse" ? "Confirm reversal" : "Save correction"}</button>
          {!selectionLocked && !recoveryClaim && <button type="button" className="loyal-btn-alt" disabled={Boolean(busy)} onClick={() => { setMode(""); setCustomer(null); setPhone(""); setReason(""); }}>Cancel</button>}
        </div>
      </form>
    </div>}
  </section>;
}
