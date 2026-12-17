"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Download, Search, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { call, type Customer } from "@/lib/api";
import { FlowHeader, Notice, PanelTitle } from "@/components/loyalty/ui";
import { dateTime, initials, message, phoneNumber } from "@/components/loyalty/format";
import { Pager } from "@/components/loyalty/sales";

type PrivacyCase = { id: string; name: string; customer: string; kind: string; at: string };
const privacyLabels: Record<string, string> = { access: "Data access", correction: "Data correction", erasure: "Erasure", withdraw: "Loyalty withdrawal" };

export function CustomerDirectory({ cafe }: { cafe: string }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState({ page: 0, term: "", attempt: 0 });
  const [clients, setClients] = useState<Customer[] | null>(null);
  const [cases, setCases] = useState<PrivacyCase[] | null>(null);
  const [casesVersion, setCasesVersion] = useState(0);
  const [directoryError, setDirectoryError] = useState("");
  const [casesError, setCasesError] = useState("");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [active, setActive] = useState<PrivacyCase | null>(null);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    let cancelled = false;
    void call<Customer[]>("cafe_directory", { c: cafe, ...(query.term ? { search: query.term } : {}), page_no: query.page }).then(
      (records) => { if (!cancelled) setClients(records); },
      (failure) => { if (!cancelled) setDirectoryError(message(failure)); },
    );
    return () => { cancelled = true; };
  }, [cafe, query]);

  useEffect(() => {
    let cancelled = false;
    void call<PrivacyCase[]>("cafe_cases", { c: cafe }).then(
      (records) => { if (!cancelled) setCases(records); },
      (failure) => { if (!cancelled) setCasesError(message(failure)); },
    );
    return () => { cancelled = true; };
  }, [cafe, casesVersion]);

  function runSearch(page: number, term: string) {
    setDirectoryError("");
    setClients(null);
    setSelected(null);
    setQuery({ page, term, attempt: query.attempt + 1 });
  }

  return <div className="loyal-view">
    <FlowHeader title="Customers" description="Find loyalty accounts and respond to customer privacy requests." />
    <div className="loyal-stack">
      <section className="loyal-panel loyal-form">
        <PanelTitle icon={UsersRound} title="Customer directory">Search for a name or exact Indian mobile number.</PanelTitle>
        <form method="post" className="loyal-search" onSubmit={(event) => { event.preventDefault(); runSearch(0, phoneNumber(search) ?? search.trim()); }}>
          <label className="loyal-field">Name or mobile number<input className="loyal-input" type="search" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} /></label>
          <button className="loyal-btn"><Search size={17} />Search</button>
        </form>
        {directoryError && <Notice>{directoryError}</Notice>}
        {!directoryError && !clients && <p role="status" className="loyal-muted">Loading customers…</p>}
        {clients?.length ? <div className="loyal-table-wrap" tabIndex={0} role="region" aria-label="Customer results"><table className="loyal-table">
          <thead><tr><th scope="col">Customer</th><th scope="col">Available</th><th scope="col">Pending</th><th scope="col">Reserved</th><th scope="col">Portal</th><th scope="col">Details</th></tr></thead>
          <tbody>{clients.map((client) => <tr key={client.id}><td><div className="loyal-identity"><span className="loyal-initials" aria-hidden="true">{initials(client.name)}</span><div><b>{client.name}</b><small>Mobile ending {client.last4}</small></div></div></td><td>{client.available}</td><td>{client.pending}</td><td>{client.reserved}</td><td>{client.linked ? "Linked" : "Unlinked"}</td><td><button type="button" aria-label={`View ${client.name}`} className="loyal-btn-alt" onClick={() => setSelected(client)}>View</button></td></tr>)}</tbody>
        </table></div> : clients && <p className="loyal-muted">No customers matched this search.</p>}
        {clients && <Pager page={query.page} next={clients.length === 25} onChange={(next) => runSearch(next, query.term)} />}
      </section>
      {selected && <DirectoryDetail key={selected.id} cafe={cafe} customer={selected} close={() => setSelected(null)} />}
      <section className="loyal-panel loyal-form">
        <PanelTitle icon={ShieldCheck} title="Privacy requests">Review open requests from the customer portal.</PanelTitle>
        {feedback && <Notice tone="good">{feedback}</Notice>}
        {casesError && <Notice>{casesError}</Notice>}
        {!cases && !casesError && <p role="status" className="loyal-muted">Loading privacy requests…</p>}
        {cases?.length ? <div className="loyal-table-wrap" tabIndex={0} role="region" aria-label="Open privacy requests"><table className="loyal-table"><thead><tr><th scope="col">Request</th><th scope="col">Customer</th><th scope="col">Received (IST)</th><th scope="col">Review</th></tr></thead><tbody>
          {cases.map((item) => <tr key={item.id}><td>{privacyLabels[item.kind] ?? item.kind}</td><td>{item.name}</td><td>{dateTime(item.at)}</td><td><button aria-label={`Review ${privacyLabels[item.kind]} for ${item.name}`} className="loyal-btn-alt" onClick={() => { setActive(item); setFeedback(""); }}>Review</button></td></tr>)}
        </tbody></table></div> : cases && <p className="loyal-muted">No open privacy requests.</p>}
      </section>
      {active && <CaseDetail key={active.id} cafe={cafe} active={active} close={() => setActive(null)} complete={() => {
        setActive(null);
        setFeedback(`${privacyLabels[active.kind] ?? "Privacy request"} resolved.`);
        setCasesVersion((current) => current + 1);
        runSearch(query.page, query.term);
      }} />}
    </div>
  </div>;
}

function DirectoryDetail({ cafe, customer, close }: { cafe: string; customer: Customer; close: () => void }) {
  const [email, setEmail] = useState("");
  const [evidence, setEvidence] = useState("");
  const [code, setCode] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function issue(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !email.trim() || evidence.trim().length < 3 || (customer.linked && !confirmed)) return;
    lock.current = true;
    setError("");
    setBusy(true);
    try {
      setCode(await call<string>("cafe_issue_link", { c: cafe, customer: customer.id, email_address: email.trim(), evidence: evidence.trim() }));
    } catch (failure) {
      setError(message(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <section className="loyal-panel loyal-form">
    <PanelTitle icon={UserRound} title={customer.name}>Mobile ending {customer.last4} · {customer.linked ? "Portal linked" : "Portal not linked"}</PanelTitle>
    <div className="loyal-actions"><Link className="loyal-btn-alt" href={`/protected/transactions?customer=${customer.id}`}>View transactions</Link><button className="loyal-btn-alt" disabled={busy} onClick={close}>Close profile</button></div>
    <div className="loyal-detail">
      <h3>{customer.linked ? "Recover portal access" : "Invite to the loyalty portal"}</h3>
      <p className="loyal-muted">Verify a past POS receipt in person before creating a code. Share the code only with the customer.</p>
      {error && <Notice>{error}</Notice>}
      {code ? <Notice tone="good">One-time code <strong className="loyal-code">{code}</strong>. It expires after 15 minutes. Ask the customer to verify their email at /my/link.</Notice> :
        <form method="post" className="loyal-form" onSubmit={issue}>
          <div className="loyal-field-grid"><label className="loyal-field">Customer email<input className="loyal-input" type="email" autoComplete="off" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} required disabled={busy} /></label><label className="loyal-field">What did you verify?<input className="loyal-input" value={evidence} minLength={3} maxLength={240} onChange={(event) => setEvidence(event.target.value)} required disabled={busy} /><small>Describe the receipt check briefly. Leave out passwords and personal data.</small></label></div>
          {customer.linked && <label className="loyal-check"><input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />I verified the customer in person. Creating a recovery code immediately disconnects the old portal account and cancels its outstanding approvals.</label>}
          <div><button className="loyal-btn" disabled={busy}>{busy ? "Creating code…" : customer.linked ? "Create recovery code" : "Create one-time code"}</button></div>
        </form>}
    </div>
  </section>;
}

function CaseDetail({ cafe, active, close, complete }: { cafe: string; active: PrivacyCase; close: () => void; complete: () => void }) {
  const [reason, setReason] = useState("");
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const erases = active.kind === "erasure" || active.kind === "withdraw";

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

  function exportData() {
    void run("export", async () => {
      const data = await call<unknown>("cafe_export", { c: cafe, customer: active.customer });
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `cafe-os-privacy-${active.id}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  function resolve(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim() || (erases && !confirm) || (active.kind === "correction" && !name.trim())) return;
    void run("resolve", async () => {
      await call("cafe_close_case", { c: cafe, case_id: active.id, reason: reason.trim(), ...(active.kind === "correction" ? { corrected_name: name.trim() } : {}) });
      complete();
    });
  }

  return <section className="loyal-panel loyal-form">
    <PanelTitle icon={ShieldCheck} title={privacyLabels[active.kind] ?? "Privacy request"}>{active.name} · {dateTime(active.at)} (IST)</PanelTitle>
    <p className="loyal-muted">Reference {active.id}</p>
    {error && <Notice>{error}</Notice>}
    {active.kind === "access" && <div className="loyal-actions"><button className="loyal-btn-alt" disabled={Boolean(busy)} onClick={exportData}><Download size={17} />{busy === "export" ? "Preparing…" : "Download customer data"}</button></div>}
    <form method="post" onSubmit={resolve} className="loyal-form">
      {active.kind === "correction" && <label className="loyal-field">Corrected customer name<input className="loyal-input" maxLength={100} required value={name} onChange={(event) => setName(event.target.value)} disabled={Boolean(busy)} /></label>}
      <label className="loyal-field">Resolution<textarea className="loyal-input" maxLength={240} required value={reason} onChange={(event) => setReason(event.target.value)} disabled={Boolean(busy)} /></label>
      {erases && <label className="loyal-check"><input type="checkbox" required checked={confirm} onChange={(event) => setConfirm(event.target.checked)} disabled={Boolean(busy)} />Remove contact details and portal access for this loyalty account.</label>}
      <div className="loyal-actions"><button className={erases ? "loyal-btn-danger" : "loyal-btn"} disabled={Boolean(busy)}>{busy === "resolve" ? "Saving…" : "Resolve request"}</button><button type="button" className="loyal-btn-alt" onClick={close} disabled={Boolean(busy)}>Close review</button></div>
    </form>
  </section>;
}
