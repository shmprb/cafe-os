"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Coffee, Gift, House, KeyRound, ReceiptText, ShieldCheck, UserRound, WalletCards } from "lucide-react";
import { SignOut } from "@/components/layout/sign-out";
import { ApiError, call, type Claim, type Customer, type Reward, type Sale, type Workspace } from "@/lib/api";
import { Balances, Empty, FlowHeader, Notice, PanelTitle, RewardCopy, Status } from "@/components/loyalty/ui";
import { dateTime, message, money } from "@/components/loyalty/format";
import { Pager, SalesTable } from "@/components/loyalty/sales";
import { Club } from "@/features/marketing/club";

export type PortalView = "home" | "rewards" | "history" | "account" | "link";
type Cafe = { id: string; name: string };
type PortalData = { customer: Customer; rewards: Reward[]; rate: number; claims: Claim[] };

const navigation = [
  { key: "home", title: "Overview", icon: House },
  { key: "rewards", title: "Rewards", icon: Gift },
  { key: "history", title: "History", icon: ReceiptText },
  { key: "account", title: "Account", icon: UserRound },
] as const;

function path(view: PortalView, cafe?: string) {
  const base = view === "home" ? "/my" : `/my/${view}`;
  return cafe ? `${base}?c=${encodeURIComponent(cafe)}` : base;
}

export function Portal({ view, cafe, workspace, source }: { view: PortalView; cafe?: Cafe; workspace: Workspace; source:{c?:string;invite?:string;focus?:string} }) {
  const router = useRouter();
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [feedback, setFeedback] = useState("");
  const [code, setCode] = useState("");
  const [withdrawn, setWithdrawn] = useState(false);
  const actionLock = useRef(false);
  const version = useRef(0);
  const pendingClaims = useRef(new Set<string>());
  const pendingCafe = useRef<string | undefined>(undefined);
  const cafeId = cafe?.id;

  useEffect(() => {
    if (!cafeId || view === "link" || withdrawn) return;
    let stopped = false;
    let timer: number;
    async function update() {
      const request = version.current;
      try {
        const portal = await call<PortalData>("cafe_portal", { c: cafeId });
        if (!stopped && request === version.current && !actionLock.current) {
          if (pendingCafe.current !== cafeId) {
            pendingClaims.current = new Set();
            pendingCafe.current = cafeId;
          }
          const nextPending = new Set(portal.claims.filter((claim) => claim.status === "requested").map((claim) => claim.id));
          const vanished = [...pendingClaims.current].some((id) => !nextPending.has(id));
          pendingClaims.current = nextPending;
          setData(portal);
          setError("");
          if (vanished) setFeedback("A pending reward request is no longer active. Ask café staff if you still want the reward.");
        }
      } catch (failure) {
        if (!stopped && request === version.current && !actionLock.current) {
          setData(null);
          setError(message(failure));
        }
      }
      if (!stopped) timer = window.setTimeout(update, 3000);
    }
    void update();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [cafeId, view, withdrawn]);

  async function run(task: string, action: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true;
    version.current += 1;
    setBusy(task);
    setFeedback("");
    try {
      await action();
    } catch (failure) {
      setFeedback(message(failure));
    } finally {
      actionLock.current = false;
      setBusy("");
    }
  }

  function linkCustomer(event: FormEvent) {
    event.preventDefault();
    const normalized = code.trim().toLowerCase();
    if (!/^(?:[0-9a-f]{32}|[0-9a-f]{64})$/.test(normalized)) {
      setFeedback("Enter the full one-time code from your café.");
      return;
    }
    void run("link", async () => {
      const id = await call<string>("cafe_link_customer", { code: normalized });
      const carry=new URLSearchParams();
      if(id===source.c && source.invite) carry.set("invite",source.invite);
      if(id===source.c && source.focus) carry.set("focus",source.focus);
      router.replace(path("home", id)+(carry.size?"&"+carry:""));
      router.refresh();
    });
  }

  function decide(claim: Claim, op: "approve" | "decline") {
    void run(claim.id, async () => {
      let response: Claim;
      try {
        response = await call<Claim>("cafe_claim", { claim: claim.id, op });
      } catch (failure) {
        if (op === "approve" && failure instanceof ApiError && failure.code === "QUOTE_CHANGED") {
          pendingClaims.current.delete(claim.id);
          setData((current) => current ? { ...current, claims: current.claims.filter((record) => record.id !== claim.id) } : current);
          setFeedback("This reward request is no longer valid because the café's rules changed. Ask café staff to start a new request.");
          return;
        }
        throw failure;
      }
      if (response.status !== "requested") pendingClaims.current.delete(claim.id);
      setData((current) => current ? { ...current, claims: current.claims.map((record) => record.id === response.id ? response : record) } : current);
      const expected = op === "approve" ? "approved" : "declined";
      setFeedback(response.status === expected
        ? (op === "approve" ? "Reward approved. Let the café know at the counter." : "Reward declined.")
        : response.status === "cancelled"
          ? "This reward request is no longer valid because the café's rules changed. Ask café staff to start a new request."
          : response.status === "expired"
            ? "This reward request expired. Ask café staff if you still want the reward."
            : `This request is ${response.status}.`);
    });
  }

  return <div className="loyal-view">
    <header className="loyal-portal-head"><div className="loyal-portal-frame loyal-portal-bar">
      <Link href={path("home", cafeId)} className="loyal-portal-brand"><span className="loyal-icon"><Coffee size={22} /></span>Motherboard</Link>
      <nav className="loyal-portal-nav" aria-label="Customer portal">{navigation.map(({ key, title, icon: Icon }) =>
        <Link key={key} href={path(key, cafeId)} aria-current={view === key ? "page" : undefined}><Icon size={16} aria-hidden="true" />{title}</Link>)}</nav>
    </div></header>
    <main className="loyal-portal-frame loyal-portal-body">
      <FlowHeader title={view === "home" ? "Your loyalty" : view === "link" ? "Link a café" : view === "account" ? "Your account" : view === "history" ? "Points history" : "Rewards"} description={{
        home: "Check your points and approve a reward at the counter.",
        link: "Use the one-time invitation code your café gave you in person.",
        account: "Manage your linked loyalty and send privacy requests to your café.",
        history: "See how you earned and redeemed points.",
        rewards: "See which free items you can claim on your next visit.",
      }[view]}>
        {cafe && view !== "link" && <label className="loyal-field">Café<select className="loyal-input" value={cafe.id} onChange={(event) => router.replace(path(view, event.target.value))}>{workspace.links.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      </FlowHeader>
      {view === "link" ? <section className="loyal-panel loyal-stack">
        <PanelTitle icon={KeyRound} title="Invitation code">Signed in as {workspace.email}. Use the email you gave the café. Codes expire after 15 minutes. If your code fails, check the email address and ask café staff for a fresh code.</PanelTitle>
        {feedback && <Notice>{feedback}</Notice>}
        <form method="post" className="loyal-form" onSubmit={linkCustomer}>
          <label className="loyal-field">One-time invitation code<input name="code" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} className="loyal-input" value={code} onChange={(event) => setCode(event.target.value)} required maxLength={64} disabled={Boolean(busy)} /></label>
          <div className="loyal-actions"><button className="loyal-btn" disabled={Boolean(busy)}>{busy ? "Linking…" : "Link my loyalty"}<ArrowRight size={16} /></button><Link href={path("account", cafeId)} className="loyal-btn-alt">Account settings</Link></div>
        </form>
      </section> : <div className="loyal-stack">
        {error && <Notice>{error}</Notice>}
        {feedback && <Notice tone="info">{feedback}</Notice>}
        {data?.claims.filter((claim) => claim.status === "requested" || claim.status === "approved").map((claim) => <section className="loyal-panel loyal-form" key={claim.id}>
          <div className="loyal-actions"><Status status={claim.status} /></div>
          <PanelTitle icon={Gift} title={claim.original ? "Approve a reward correction" : "Approve a reward"}>{claim.outlet} requested {claim.item} for {claim.cost} points on a {money(claim.amount)} paid subtotal.</PanelTitle>
          {claim.status === "requested" ? <>
            <p className="loyal-muted">Expires {dateTime(claim.expires)} (IST). Approve only if you recognize this purchase.</p>
            <div className="loyal-actions"><button className="loyal-btn" disabled={Boolean(busy)} onClick={() => decide(claim, "approve")}>{busy === claim.id ? "Working…" : "Approve reward"}</button><button className="loyal-btn-alt" disabled={Boolean(busy)} onClick={() => decide(claim, "decline")}>Decline</button></div>
          </> : <Notice tone="good">Approved. Café staff can now complete your reward.</Notice>}
        </section>)}
        {!cafe && view !== "account" && <Empty icon={KeyRound} title="Link your first café" description="Ask café staff for an invitation code to see your points and rewards here." href="/my/link" action="Enter invitation code" />}
        {cafe && !data && !error && view !== "account" && <p role="status" className="loyal-muted">Loading your points…</p>}
        {data && cafe && view === "home" && <div className="loyal-layout">
          <section className="loyal-panel loyal-summary">
            <PanelTitle icon={WalletCards} title={cafe.name}>{data.customer.name} · {data.rate} points per ₹100 paid</PanelTitle>
            <p className="loyal-big">{data.customer.available.toLocaleString("en-IN")}<span>available points</span></p>
            <p className="loyal-muted">Use points at any {cafe.name} outlet.</p>
            <Balances balance={data.customer} />
          </section>
          <section className="loyal-panel loyal-form"><PanelTitle icon={Gift} title="Your next reward">New points are available the next day in India. Reserved points are held for an approved reward.</PanelTitle><div><Link className="loyal-btn" href={path("rewards", cafe.id)}>Browse rewards <ArrowRight size={17} /></Link></div></section>
        </div>}
        {data && cafe && view==="home" && <Club cafe={cafe} member={data.customer.name} points={data.customer.available} invite={source.invite} focus={source.focus}/>}
        {data && view === "rewards" && (data.rewards.length ? <section className="loyal-panel loyal-stack">
          <PanelTitle icon={Gift} title="Free items">{data.customer.available} points available. Ask the café to start a reward at checkout.</PanelTitle>
          <ul className="loyal-rewards">{data.rewards.filter((reward) => reward.active).map((reward) => <li key={reward.version} className="loyal-reward"><div><RewardCopy reward={reward} /></div><em>{reward.cost} pts</em></li>)}</ul>
        </section> : <Empty icon={Gift} title="No rewards on offer" description="Check back after your café adds a reward." />)}
        {cafe && view === "history" && <MySales cafe={cafe.id} />}
        {view === "account" && <div className="loyal-layout">
          <section className="loyal-panel loyal-form">
            <PanelTitle icon={UserRound} title="Signed-in email">{workspace.email}</PanelTitle>
            <div className="loyal-actions"><Link className="loyal-btn-alt" href={path("link", cafeId)}>Link another café</Link><SignOut customer className="loyal-btn-alt" /></div>
          </section>
          <section className="loyal-panel loyal-form">
            <PanelTitle icon={ShieldCheck} title="Help and privacy">{cafe ? `Ask ${cafe.name} for help with points, a missing purchase, or your personal data.` : "Link a café to send a request about your loyalty data."}</PanelTitle>
            {cafe && <PrivacyForm cafe={cafe.id} unavailable={withdrawn} onWithdraw={() => { setData(null); setError(""); setWithdrawn(true); }} />}
          </section>
        </div>}
      </div>}
    </main>
    <footer className="loyal-portal-footer"><div className="loyal-portal-frame">Motherboard · Café loyalty portal</div></footer>
  </div>;
}

function MySales({ cafe }: { cafe: string }) {
  const [page, setPage] = useState(0);
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let stopped = false;
    void call<Sale[]>("cafe_my_history", { c: cafe, page_no: page }).then(
      (rows) => { if (!stopped) setSales(rows); },
      (failure) => { if (!stopped) setError(message(failure)); },
    );
    return () => { stopped = true; };
  }, [cafe, page]);
  if (error) return <Notice>{error}</Notice>;
  if (!sales) return <p role="status" className="loyal-muted">Loading transactions…</p>;
  return <div className="loyal-stack">
    {sales.length > 0 ? <section className="loyal-panel"><SalesTable sales={sales} /></section> : <Empty icon={ReceiptText} title="No transactions on this page" description="Your points activity will appear after the café saves a loyalty sale." />}
    <Pager page={page} next={sales.length === 25} onChange={(value) => { setSales(null); setPage(value); }} />
  </div>;
}

function PrivacyForm({ cafe, unavailable, onWithdraw }: { cafe: string; unavailable: boolean; onWithdraw: () => void }) {
  const [kind, setKind] = useState<"access" | "correction" | "erasure" | "withdraw">("access");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const lock = useRef(false);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setResult(null);
    setSending(true);
    try {
      const id = await call<string>("cafe_privacy", { c: cafe, op: kind });
      setResult({ ok: true, message: `Request sent. Your café can look it up with reference ${id}.` });
      if (kind === "withdraw") onWithdraw();
    } catch (failure) {
      setResult({ ok: false, message: message(failure) });
    } finally {
      lock.current = false;
      setSending(false);
    }
  }
  return <form method="post" className="loyal-form" onSubmit={send}>
    <label className="loyal-field">Privacy request<select className="loyal-input" value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); setResult(null); }} disabled={sending || unavailable}><option value="access">Get a copy of my data</option><option value="correction">Correct my personal data</option><option value="erasure">Request erasure</option><option value="withdraw">Withdraw from loyalty</option></select></label>
    {kind === "withdraw" && !unavailable && <Notice tone="info">Withdrawing immediately removes your portal access for this café and cancels any reward requests waiting for approval.</Notice>}
    <div><button className="loyal-btn" disabled={sending || unavailable}>{sending ? "Sending…" : "Send privacy request"}</button></div>
    {result && <Notice tone={result.ok ? "good" : "error"}>{result.message}</Notice>}
  </form>;
}
