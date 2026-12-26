"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck, Coffee, Gift, MapPin, ReceiptText, Search, Sparkles, UserRound, WalletCards } from "lucide-react";
import { call, type Claim, type Customer, type Sale, type Workspace } from "@/lib/api";
import { Balances, Empty, FlowHeader, Notice, PanelTitle, ReceiptFields, RewardCopy, Status } from "@/components/loyalty/ui";
import { initials, message, money, paidPaise, phoneNumber, todayIST } from "@/components/loyalty/format";

import {type CheckoutRequest as Request,type CheckoutBill as Bill,saveApprovalReference,readApprovalReferences,clearApprovalReference,claimScopeMatches,terminalClaimMessage,failureKind,previewPoints,confirmBillForCurrentRules} from "./logic";

function readSavedBill(key: string): Bill | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function saveBill(key: string, bill: Bill | null) {
  try {
    if (bill) sessionStorage.setItem(key, JSON.stringify(bill));
    else sessionStorage.removeItem(key);
  } catch {
    // The current tab can still retry using its in-memory draft.
  }
}

function Countdown({ expires }: { expires: string }) {
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const refresh = () => setSeconds(Math.max(0, Math.ceil((Date.parse(expires) - Date.now()) / 1000)));
    const tick = window.setInterval(refresh, 500);
    return () => window.clearInterval(tick);
  }, [expires]);
  return seconds === null ? null : <span className="loyal-counter" aria-label={`${seconds} seconds remaining`}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>;
}

export function Checkout({ workspace }: { workspace: Workspace }) {
  const cafe = workspace.cafe;
  const outlets = workspace.outlets.filter((outlet) => outlet.active);
  const storageKey = `cafe-os:checkout:${workspace.user}:${cafe?.id}`;
  const [outlet, setOutlet] = useState(outlets[0]?.id ?? "");
  const [phone, setPhone] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [searched, setSearched] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [subtotal, setSubtotal] = useState("");
  const [redeem, setRedeem] = useState(false);
  const [reward, setReward] = useState("");
  const [claimDraft, setClaimDraft] = useState<Request | null>(null);
  const [claim, setClaim] = useState<Claim | null>(null);
  const [receipt, setReceipt] = useState("");
  const [series, setSeries] = useState("");
  const [date, setDate] = useState(todayIST);
  const [bill, setBill] = useState<Bill | null>(null);
  const [mayEditBill, setMayEditBill] = useState(false);
  const [denied,setDenied]=useState(false);
  const [restoring,setRestoring]=useState(true);
  const [handoff,setHandoff]=useState("");
  const [reviewRate,setReviewRate]=useState<{rate:number;rule:string}|null>(null);
  const [liveCatalog,setLiveCatalog]=useState<{rate:number;rule:string;rewards:Workspace["rewards"]}|null>(null);
  const activeRate=liveCatalog?.rate??cafe?.rate??0;
  const activeRule=liveCatalog?.rule??cafe?.rule??"";
  const activeRewards=liveCatalog?.rewards??workspace.rewards;
  const [sale, setSale] = useState<Sale | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState(false);
  const operation = useRef(false);
  const lookupVersion = useRef(0);
  const phoneField = useRef<HTMLInputElement>(null);
  const posField = useRef<HTMLDivElement>(null);
  const amount = paidPaise(subtotal);
  const estimate = amount !== null ? Math.floor((amount * activeRate) / 10000) : 0;
  const outletObject = outlets.find((item) => item.id === outlet);
  const locked = Boolean(claimDraft || claim || bill || sale);
  const selected = activeRewards.find((item) => item.version === reward);
  const claimWaiting = claim?.status === "requested" ? claim.id : undefined;
  const claimApproved = claim?.status === "approved";
  const activeClaim = claim?.status === "requested" || claimApproved;
  const liveClaim = activeClaim && !bill && !sale && !denied ? claim?.id : undefined;
  const showReceipt = Boolean(customer && amount !== null && (!redeem || claimApproved) && !bill && !sale);
  const confirmedBalance = (sale && (customer || cafe?.role === "owner") ? sale.balance : null) ?? (customer && claimApproved && claim ? {
    available: customer.available - claim.cost,
    pending: customer.pending,
    reserved: customer.reserved + claim.cost,
  } : customer);

  useEffect(() => {
    let stopped=false;
    let timer:number;
    async function resume(){
      if(!cafe)return;
      const saved=readSavedBill(storageKey);
      if(saved && saved.c===cafe.id && workspace.outlets.some(o=>o.id===saved.o && o.active)){
        setBill(saved);
        setOutlet(saved.o);
        if(saved.review==="quote"){
          try{
            const found=await call<Sale|null>("cafe_result",{c:saved.c,req:saved.req});
            const freshWorkspace=found ? null : await call<Workspace>("cafe_workspace");
            const fresh=freshWorkspace?.cafe;
            if(stopped)return;
            if(found){setSale(found);setBill(null);saveBill(storageKey,null)}
            else if(fresh?.id===saved.c){
              if(!freshWorkspace)return;
              setReviewRate(fresh);
              setLiveCatalog({rate:fresh.rate,rule:fresh.rule,rewards:freshWorkspace.rewards});
            }else {setDenied(true);saveBill(storageKey,null)}
          }catch(err){if(!stopped){if(failureKind(err)==="access"){setDenied(true);saveBill(storageKey,null)}else setError(message(err))}}
        }
        if(!stopped)setRestoring(false);
        return;
      }
      try{
        const refs=readApprovalReferences(localStorage,workspace.user,cafe.id);
        for(const ref of refs){
          if(!workspace.outlets.some(o=>o.active&&o.id===ref.outlet)){clearApprovalReference(localStorage,workspace.user,cafe.id,ref.outlet);continue;}
          const status=await call<Claim|null>("cafe_checkout_claim",{c:cafe.id,o:ref.outlet,req:ref.claim});
          if(stopped)return;
          if(status&&!claimScopeMatches(status,{cafe:cafe.id,outlet:ref.outlet}))continue;
          const end=status&&terminalClaimMessage(status.status);
          if(!status||end){
            clearApprovalReference(localStorage,workspace.user,cafe.id,ref.outlet);
            if(end)setError(end.text);
            continue;
          }
          setHandoff(status.status==="approved"?
            "A reward is approved and points are held. Keep the original receipt. Ask the owner to check Recovery and complete or release the reward before starting again.":
            "Pending approval. Keep the receipt and wait for the customer. Do not start another request.");
          timer=window.setTimeout(resume,2500);
          return;
        }
        setHandoff("");
      }catch(err){
        if(stopped)return;
        if(failureKind(err)==="access")setDenied(true);
        else setHandoff("Could not check for an open reward. Keep the original receipt and ask the owner to check Recovery. Refresh to check again.");
      }
      if(!stopped)setRestoring(false);
    }
    timer=window.setTimeout(resume,0);
    return ()=>{stopped=true;window.clearTimeout(timer)};
  },[storageKey,cafe,workspace.outlets,workspace.user]);

  useEffect(() => {
    if (!liveClaim) return;
    let stopped = false;
    let timer: number;
    async function check() {
      try {
        const status = await call<Claim>("cafe_claim", { claim: liveClaim, op: "status" });
        if (stopped) return;
        setPollError(false);
        if(terminalClaimMessage(status.status))clearApprovalReference(localStorage,workspace.user,status.c,status.o);
        setClaim((current) => current?.id === status.id && (current.status === "requested" || current.status === "approved") ? status : current);
        if (status.status !== "requested" && status.status !== "approved") return;
      } catch (failure) {
        if (stopped) return;
        if(failureKind(failure)==="access"){setDenied(true);return;}
        setPollError(true);
      }
      timer = window.setTimeout(check, 2200);
    }
    timer = window.setTimeout(check, 1000);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [liveClaim,workspace.user]);

  useEffect(() => {
    if (claimApproved) posField.current?.focus();
  }, [claimApproved]);

  if (!cafe) return <div className="loyal-view"><Empty title="Choose a café workspace" description="Open your café workspace before starting loyalty checkout." href="/protected" action="Open workspace" /></div>;
  if (!outletObject) return <div className="loyal-view"><Empty icon={MapPin} title="No checkout outlet" description="An active outlet assignment is needed before you can record a sale." /></div>;

  if(denied)return <Notice>Access changed. Stop here and keep the original receipt. Ask the owner to check Transactions and Recovery before doing anything else.</Notice>;
  if(handoff)return <section className="loyal-panel loyal-form"><Notice tone="info">{handoff}</Notice>{cafe.role==="owner"&&<Link href="/protected/owner/recovery">Open Recovery</Link>}<button className="loyal-btn-alt" onClick={()=>window.location.reload()}>Check again</button></section>;
  if(restoring)return <p role="status">Checking for an interrupted checkout…</p>;

  function clearLookup() {
    lookupVersion.current += 1;
    setCustomer(null);
    setSearched(false);
    setSubtotal("");
    setRedeem(false);
    setReward("");
    setName("");
    setConsent(false);
    setEmail("");
    setReceipt("");
    setSeries("");
    setDate(todayIST());
    setError("");
  }

  function nextSale() {
    clearLookup();
    setPhone("");
    setClaim(null);
    setClaimDraft(null);
    setReceipt("");
    setSeries("");
    setDate(todayIST());
    setSale(null);
    setBill(null);
    setMayEditBill(false);
    saveBill(storageKey, null);
    window.requestAnimationFrame(() => phoneField.current?.focus());
  }

  async function run(task: string, action: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setBusy(task);
    setError("");
    try {
      await action();
    } catch (failure) {
      if(failureKind(failure)==="access"){
        saveBill(storageKey,null);
        setDenied(true);
        clearLookup();
        setPhone("");
        setClaim(null);
      }else setError(message(failure));
    } finally {
      operation.current = false;
      setBusy("");
    }
  }

  function lookup(event: FormEvent) {
    event.preventDefault();
    const number = phoneNumber(phone);
    if (!number) return setError("Enter a valid 10-digit Indian mobile number.");
    if (!cafe || locked || operation.current) return;
    const version = ++lookupVersion.current;
    setCustomer(null);
    setSearched(false);
    void run("lookup", async () => {
      try {
        const result = await call<Customer | null>("cafe_find_loyalty_customer", { p_cafe: cafe.id, p_outlet: outlet, p_phone: number });
        if (lookupVersion.current !== version) return;
        setCustomer(result);
        setSearched(true);
      } catch (failure) {
        if (lookupVersion.current === version) throw failure;
      }
    });
  }

  function register(event: FormEvent) {
    event.preventDefault();
    const number = phoneNumber(phone);
    if (!cafe || !number || !name.trim() || !consent) return setError("Enter a name and confirm the customer agreed to join.");
    const version = lookupVersion.current;
    void run("register", async () => {
      const result = await call<Customer>("cafe_register_loyalty_customer", {
        p_cafe: cafe.id, p_outlet: outlet, p_phone: number, p_name: name.trim(), agree: true,
        ...(email.trim() ? { email_address: email.trim() } : {}),
      });
      if (lookupVersion.current === version) setCustomer(result);
    });
  }

  function requestReward() {
    if (!cafe || !customer || amount === null || !selected || operation.current) return;
    if (!claimDraft && (amount < selected.minimum || customer.available < selected.cost || !customer.linked)) return;
    const request = claimDraft ?? {
      c: cafe.id, o: outlet, customer: customer.id, version: selected.version, amount, req: crypto.randomUUID(), rule: activeRule,
    };
    try {
      if(!saveApprovalReference(localStorage,workspace.user,cafe.id,outlet,request.req))throw Error();
    }catch{
      setError("Allow local storage so this approval can be recovered if the tab closes.");
      return;
    }
    setClaimDraft(request);
    void run("request", async () => {
      try {
        const response = await call<Claim>("cafe_request_reward", request);
        setClaim(response);
        setClaimDraft(null);
      } catch (failure) {
        const kind=failureKind(failure);
        if (kind==="rejected" || kind==="quote") {setClaimDraft(null);clearApprovalReference(localStorage,workspace.user,cafe.id,outlet)}
        if (kind==="quote") {
          try {
            const fresh=await call<Workspace>("cafe_workspace");
            if(fresh.cafe?.id===cafe.id)setLiveCatalog({rate:fresh.cafe.rate,rule:fresh.cafe.rule,rewards:fresh.rewards});
          } catch {}
          throw new Error("The café's rules changed. Review the updated rate and request the reward again.");
        }
        throw failure;
      }
    });
  }

  function cancelClaim() {
    if (!claim) return;
    void run("cancel", async () => {
      setClaim(await call<Claim>("cafe_claim", { claim: claim.id, op: "cancel" }));
      clearApprovalReference(localStorage,workspace.user,claim.c,claim.o);
    });
  }

  function continueEarning() {
    setClaim(null);
    setReward("");
    setRedeem(false);
    setError("");
    setPollError(false);
  }

  function record(unchanged: Bill, retry=false) {
    if (operation.current) return;
    setBill(unchanged);
    setMayEditBill(false);
    saveBill(storageKey, unchanged);
    void run("record", async () => {
      let result:Sale|null=null;
      const check=()=>call<Sale|null>("cafe_result",{c:unchanged.c,req:unchanged.req});
      if(retry)result=await check();
      try{
        if(!result && unchanged.review!=="quote")result=await call<Sale>("cafe_record_loyalty_sale",unchanged);
      }catch(failure){
        const kind=failureKind(failure);
        if(kind==="access")throw failure;
        try{result=await check()}catch(checkError){
          if(failureKind(checkError)==="access")throw checkError;
          throw Error("The receipt status is unknown. Retry this same receipt to check its status safely.");
        }
        if(!result){
          if(kind!=="quote" || unchanged.claim){
            if(kind==="rejected")setMayEditBill(true);
            throw failure;
          }
          const review={...unchanged,review:"quote" as const};
          setBill(review);
          saveBill(storageKey,review);
        }
      }
      if(!result){
        const freshWorkspace=await call<Workspace>("cafe_workspace");
        const fresh=freshWorkspace.cafe;
        if(fresh?.id!==unchanged.c){setDenied(true);return}
        setReviewRate(fresh);
        setLiveCatalog({rate:fresh.rate,rule:fresh.rule,rewards:freshWorkspace.rewards});
        return;
      }
      if(unchanged.claim)clearApprovalReference(localStorage,workspace.user,unchanged.c,unchanged.o);
      setReviewRate(null);
      setSale(result);
      setBill(null);
      saveBill(storageKey, null);
    });
  }

  function submitReceipt(event: FormEvent) {
    event.preventDefault();
    if (!cafe || !customer || !showReceipt || amount === null) return;
    if (!receipt.trim()) return setError("Enter the POS receipt number.");
    const daily = outletObject?.numbering === "daily";
    if (daily && (!date || !/^[A-Z0-9_-]{1,20}$/.test(series))) return setError("Enter the POS business date and receipt series.");
    record({
      c: cafe.id, o: outlet, customer: customer.id, req: crypto.randomUUID(), receipt_no: receipt.trim(), amount, rule: activeRule,
      ...(claimApproved && claim ? { claim: claim.id } : {}),
      ...(daily ? { series, business_day: date } : {}),
    });
  }

  return <div className="loyal-view loyal-checkout">
    <FlowHeader title="Checkout" description="Find a customer and add loyalty to their POS receipt.">
      <label className="loyal-field"><span><MapPin size={14} className="inline" /> Outlet</span><select className="loyal-input" value={outlet} disabled={locked || busy === "register"} onChange={(event) => { setOutlet(event.target.value); clearLookup(); }}>
        {outlets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
    </FlowHeader>
    <div className="loyal-layout">
      <div className="loyal-stack">
        {error && <Notice>{error}{error.includes("two-step") && <> <Link href="/auth/mfa">Verify sign-in</Link></>}</Notice>}
        {sale ? <section className="loyal-panel loyal-form">
          <PanelTitle icon={CircleCheck} title="Loyalty recorded">POS receipt {sale.receipt} · {sale.name}</PanelTitle>
          <Notice tone="good">{sale.earned} points earned{sale.spent > 0 ? ` · ${sale.spent} points redeemed` : ""}. Earned points become available tomorrow (IST).</Notice>
          <div className="loyal-actions"><button className="loyal-btn" onClick={nextSale}>New checkout <ArrowRight size={17} /></button><Link className="loyal-btn-alt" href="/protected/transactions">View transactions</Link></div>
        </section> : bill ? <section className="loyal-panel loyal-form">
          <PanelTitle icon={ReceiptText} title="Resume saving receipt">POS receipt {bill.receipt_no} · {money(bill.amount)} paid subtotal</PanelTitle>
          {bill.review==="quote" && reviewRate ? <>
            <Notice tone="info">The rules changed. No sale was saved. Review the new rate of {reviewRate.rate} points per ₹100. This receipt earns {previewPoints(bill.amount,reviewRate.rate)} points.</Notice>
            <button className="loyal-btn" disabled={Boolean(busy)} onClick={()=>record(confirmBillForCurrentRules(bill,reviewRate.rule,crypto.randomUUID()))}>Confirm and save this receipt</button>
          </>:<>
          <Notice tone="info">Retry this receipt if the last response was interrupted. The same request ID keeps it from being recorded twice.</Notice>
          <div className="loyal-actions"><button className="loyal-btn" onClick={() => record(bill,true)} disabled={Boolean(busy)}>{busy ? "Checking receipt…" : "Retry same receipt"}</button>
          {mayEditBill && (customer ? <button className="loyal-btn-alt" disabled={Boolean(busy)} onClick={() => { setBill(null); setMayEditBill(false); saveBill(storageKey, null); }}>Edit POS details</button> : <button className="loyal-btn-alt" disabled={Boolean(busy)} onClick={nextSale}>Clear unsaved receipt</button>)}</div>
          </>}
          {mayEditBill && !customer && bill.claim && <Notice tone="info">{cafe.role === "owner" ? <Link href="/protected/owner/recovery" className="underline">Review the approved reward in Recovery before starting another checkout.</Link> : "Ask the owner to review the approved reward in Recovery before starting another checkout."}</Notice>}
        </section> : <>
          <section className="loyal-panel">
            <PanelTitle icon={UserRound} title="Find a customer">Look up the mobile number they use for loyalty.</PanelTitle>
            <form method="post" onSubmit={lookup} className="loyal-search">
              <label className="loyal-field"><span>Mobile number</span><input ref={phoneField} className="loyal-input" type="tel" inputMode="tel" autoComplete="off" placeholder="+91 98765 43210" value={phone} onChange={(event) => { setPhone(event.target.value); clearLookup(); }} required disabled={locked || busy === "register"} /></label>
              <button className="loyal-btn" disabled={locked || Boolean(busy)}><Search size={17} />{busy === "lookup" ? "Searching…" : "Find customer"}</button>
            </form>
            {customer && <div className="loyal-identity" style={{ marginTop: 15 }}><span className="loyal-initials" aria-hidden="true">{initials(customer.name)}</span><div><b>{customer.name}</b><p className="loyal-muted">Mobile ending {customer.last4} · {customer.linked ? "Portal linked" : "Portal not linked"}</p></div></div>}
          </section>
          {searched && !customer && <section className="loyal-panel">
            <PanelTitle icon={UserRound} title="Register a customer">No loyalty account matched this mobile number.</PanelTitle>
            <form method="post" className="loyal-form" onSubmit={register}>
              <label className="loyal-field">Customer name<input className="loyal-input" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} disabled={Boolean(busy)} /></label>
              <label className="loyal-field"><span>Customer email <small>Optional · for portal linking</small></span><input className="loyal-input" type="email" autoComplete="off" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} disabled={Boolean(busy)} /></label>
              <details className="loyal-muted"><summary className="cursor-pointer font-semibold">Before enrolling · read to the customer</summary><p>{cafe.name} uses your name, mobile number and eligible bills to track points at its outlets. Joining is optional. A verified email lets you view and approve rewards. Ask the café owner or use Account to access or correct your information, leave the programme or request erasure. You can still purchase without joining.</p></details>
              <label className="loyal-check"><input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={Boolean(busy)} />The customer agreed to join the loyalty program.</label>
              <div><button className="loyal-btn" disabled={Boolean(busy)}>{busy === "register" ? "Registering…" : "Register customer"}</button></div>
            </form>
          </section>}
          {customer?.code && <section className="loyal-panel loyal-form"><PanelTitle icon={Sparkles} title="Portal invitation">Show this one-time code to the customer in person. It expires after 15 minutes.</PanelTitle><strong className="loyal-code">{customer.code}</strong><p className="loyal-muted">They can verify their email at <Link href="/my/link" className="underline">/my/link</Link> and enter this code. A linked account can approve rewards on their phone.</p></section>}
          {customer && <section className="loyal-panel loyal-form">
            <PanelTitle icon={Gift} title="Earn or redeem">Choose how to apply loyalty to this purchase.</PanelTitle>
            <label className="loyal-field"><span>Paid subtotal (₹)</span><input className="loyal-input" inputMode="decimal" placeholder="0.00" value={subtotal} onChange={(event) => { setSubtotal(event.target.value); setReward(""); }} disabled={locked} aria-invalid={Boolean(subtotal && amount === null)} aria-describedby="paid-subtotal-hint" /><small id="paid-subtotal-hint">{subtotal && amount === null ? "Enter ₹0.01 to ₹10,00,000 using up to two decimal places." : "Enter the paid items before tax, excluding the free item."}</small></label>
            <fieldset className="loyal-rewards" disabled={locked}><legend>Loyalty for this sale</legend>
              <label className="loyal-reward"><input type="radio" name="loyalty-mode" checked={!redeem} onChange={() => setRedeem(false)} /><div><strong>Earn points only</strong><span>Save the purchase from your POS receipt.</span></div></label>
              <label className="loyal-reward"><input type="radio" name="loyalty-mode" checked={redeem} onChange={() => { setRedeem(true); setReceipt(""); setSeries(""); setDate(todayIST()); }} disabled={!customer.linked || !activeRewards.some((item) => item.active)} /><div><strong>Redeem a free item</strong><span>{!customer.linked ? "Requires a linked customer portal." : "The customer approves using their portal."}</span></div></label>
            </fieldset>
            {redeem && !claim && <fieldset className="loyal-rewards" disabled={Boolean(claimDraft)}><legend>Choose one reward</legend>{activeRewards.filter((item) => item.active).map((item) => {
              const unavailable = customer.available < item.cost ? "More available points needed" : amount === null ? "Enter the paid subtotal" : amount < item.minimum ? "Paid subtotal below minimum" : "";
              return <label className="loyal-reward" key={item.version}><input name="reward" type="radio" checked={reward === item.version} disabled={Boolean(unavailable)} onChange={() => setReward(item.version)} /><div><RewardCopy reward={item} />{unavailable && <span className="loyal-reward-note">{unavailable}</span>}</div><em>{item.cost} pts</em></label>;
            })}</fieldset>}
            {redeem && !claim && selected && <div><button className="loyal-btn" onClick={requestReward} disabled={Boolean(busy)}>{busy === "request" ? "Sending request…" : claimDraft ? "Retry same request" : "Request customer approval"}</button></div>}
            {claim && <div className="loyal-detail">
              <div className="loyal-actions"><Status status={claim.status} />{claimWaiting && <Countdown expires={claim.expires} />}</div>
              {claimWaiting && <Notice tone="info">Ask the customer to open their loyalty portal and approve {claim.item} within three minutes. Keep the free item out of the POS until approval.</Notice>}
              {pollError && claimWaiting && <Notice>Reconnecting to check approval status…</Notice>}
              {claimApproved && <Notice tone="good">Customer approved {claim.item}. Add one free item to the POS, take payment there, and enter the receipt below.</Notice>}
              <div className="loyal-actions">
                {claim.status==="completed" && <button className="loyal-btn-alt" onClick={nextSale}>Already recorded · New checkout</button>}
                {claimWaiting && <button className="loyal-btn-alt" onClick={cancelClaim} disabled={Boolean(busy)}>Cancel request</button>}
                {!activeClaim && claim.status!=="completed" && <button className="loyal-btn-alt" onClick={continueEarning}>Continue earn-only</button>}
                {claimApproved && (cafe.role === "owner" ? <Link href="/protected/owner/recovery" className="loyal-btn-alt">Resolve interrupted checkout</Link> : <p className="loyal-muted">If checkout is interrupted, ask the owner to review the reservation.</p>)}
              </div>
            </div>}
          </section>}
          {showReceipt && <section ref={posField} tabIndex={-1} aria-label="POS receipt" className="loyal-panel">
            <PanelTitle icon={ReceiptText} title="Save POS receipt">Once payment is complete in the POS, add its receipt details here.</PanelTitle>
            <form method="post" className="loyal-form" onSubmit={submitReceipt}>
              <ReceiptFields daily={outletObject.numbering === "daily"} date={date} receipt={receipt} series={series} onDate={setDate} onReceipt={setReceipt} onSeries={setSeries} />
              <div><button className="loyal-btn" disabled={Boolean(busy)}>Save loyalty sale <ArrowRight size={17} /></button></div>
            </form>
          </section>}
        </>}
      </div>
      <aside className="loyal-stack" aria-label="Loyalty summary">
        <section className="loyal-panel loyal-summary">
          <PanelTitle icon={WalletCards} title={sale ? "Points recorded" : "Points preview"}>{reviewRate?.rate??activeRate} points per ₹100 paid</PanelTitle>
          <p className="loyal-big">{(sale?.earned ?? (bill && reviewRate ? previewPoints(bill.amount,reviewRate.rate) : estimate)).toLocaleString("en-IN")}<span>points earned</span></p>
          <p className="loyal-muted">New points become available tomorrow (IST).</p>
          {confirmedBalance && <Balances balance={confirmedBalance} />}
        </section>
        {!customer && !sale && !bill && <section className="loyal-panel"><PanelTitle icon={Coffee} title="At the counter">Loyalty points are shared across {cafe.name} outlets. Use the existing POS for payment and receipts.</PanelTitle></section>}
      </aside>
    </div>
  </div>;
}
