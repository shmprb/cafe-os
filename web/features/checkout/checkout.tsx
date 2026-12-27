"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { IndianRupee } from "lucide-react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Divider } from "@astryxdesign/core/Divider";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, Stack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Selector } from "@astryxdesign/core/Selector";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { MediaTheme } from "@astryxdesign/core/theme";
import { ApiError, call, callOnce, type Claim, type Customer, type Sale, type Workspace } from "@/lib/api";
import { newId, useLive } from "@/lib/live";
import { isEmail, limit } from "@/lib/validation/typed";
import { PageHeader, PageSection } from "@/components/layout/page";
import { useNarrow } from "@/components/layout/width";
import { Empty, failureText, Notice } from "@/components/loyalty/ui";
import { Rolling } from "@/features/commerce/rolling";
import { money, paidPaise, phoneNumber, pointsText, todayIST } from "@/components/loyalty/format";
import { foodPicture } from "@/features/rewards/picture";
import { type CheckoutRequest as Request, type CheckoutBill as Bill, saveApprovalReference, findOpenApproval, clearApprovalReference, terminalClaimMessage, failureKind, previewPoints, confirmBillForCurrentRules } from "./logic";
import { step, useStepFocus } from "@/components/layout/step-focus";
import { BillOrders, countedAdvice, useBillOrders } from "./bill-orders";
import s from "./checkout.module.css";

type IsoDate = NonNullable<React.ComponentProps<typeof DateInput>["value"]>;
type Field = "orders" | "phone" | "name" | "email" | "consent" | "receipt" | "date" | "series";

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

const figure = (value: number) => value.toLocaleString("en-IN");
const stillChecking = "Connection lost. Still checking for the answer.";

const claimTitles: Record<Claim["status"], string> = {
  requested: "Awaiting approval", approved: "Approved", declined: "Declined", expired: "Expired",
  cancelled: "Cancelled", completed: "Already recorded", released: "Released",
};

function Countdown({ expires }: { expires: string }) {
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const refresh = () => setSeconds(Math.max(0, Math.ceil((Date.parse(expires) - Date.now()) / 1000)));
    const tick = window.setInterval(refresh, 500);
    return () => window.clearInterval(tick);
  }, [expires]);
  return seconds === null ? null : (
    <Text type="large" weight="semibold" hasTabularNumbers role="timer" aria-label={`${seconds} seconds left`}>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </Text>
  );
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
  /** What is still being looked up from an earlier visit: first the kept receipt, then a reward without a receipt. */
  const [restoring,setRestoring]=useState<"receipt"|"reward"|null>("receipt");
  const [reviewRate,setReviewRate]=useState<{rate:number;rule:string}|null>(null);
  const [liveCatalog,setLiveCatalog]=useState<{rate:number;rule:string;rewards:Workspace["rewards"]}|null>(null);
  const activeRate=liveCatalog?.rate??cafe?.rate??0;
  const activeRule=liveCatalog?.rule??cafe?.rule??"";
  const activeRewards=liveCatalog?.rewards??workspace.rewards;
  const [sale, setSale] = useState<Sale | null>(null);
  const [paidOrders, setPaidOrders] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [problems, setProblems] = useState<Partial<Record<Field, string>>>({});
  const [room, stacked] = useNarrow(700);
  const flow = useStepFocus();
  const operation = useRef(false);
  const lookupVersion = useRef(0);
  const phoneField = useRef<HTMLInputElement>(null);
  const amountField = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const consentField = useRef<HTMLInputElement>(null);
  const receiptField = useRef<HTMLInputElement>(null);
  const dateField = useRef<HTMLInputElement>(null);
  const seriesField = useRef<HTMLInputElement>(null);
  const ordersField = useRef<HTMLDivElement>(null);
  const recorded = useRef<HTMLElement>(null);
  const posField = useRef<HTMLElement>(null);
  const amount = paidPaise(subtotal);
  const estimate = amount !== null ? Math.floor((amount * activeRate) / 10000) : 0;
  const outletObject = outlets.find((item) => item.id === outlet);
  const locked = Boolean(claimDraft || claim || bill || sale);
  const selected = activeRewards.find((item) => item.version === reward);
  const claimWaiting = claim?.status === "requested" ? claim.id : undefined;
  const claimApproved = claim?.status === "approved";
  const activeClaim = claim?.status === "requested" || claimApproved;
  const liveClaim = activeClaim && !bill && !sale && !denied ? claim?.id : undefined;
  const asked = useBillOrders(cafe?.id ?? "", outlet, customer && !sale && !bill && !denied ? customer.id : null);
  const advice = countedAdvice(asked);
  const showReceipt = Boolean(customer && amount !== null && (!redeem || claimApproved) && !bill && !sale && !advice);
  const confirmedBalance = (sale && (customer || cafe?.role === "owner") ? sale.balance : null) ?? (customer && claimApproved && claim ? {
    available: customer.available - claim.cost,
    pending: customer.pending,
    reserved: customer.reserved + claim.cost,
  } : customer);

  /** Only lost access ends a sale. When a sign-in ends, everything stays in place for the same person to come back to. */
  const fail = useCallback((failure: unknown) => {
    if (failureKind(failure) === "no_access") setDenied(true);
    else setError(failureText(failure));
  }, []);

  useEffect(() => {
    if (denied) saveBill(storageKey, null);
  }, [denied, storageKey]);

  useEffect(() => {
    let stopped=false;
    async function resume(){
      if(!cafe)return;
      const saved=readSavedBill(storageKey);
      if(!saved || saved.c!==cafe.id || !workspace.outlets.some(o=>o.id===saved.o && o.active)){setRestoring("reward");return}
      setBill(saved);
      setOutlet(saved.o);
      if(saved.review==="quote"){
        try{
          const found=await call<Sale|null>("cafe_result",{c:saved.c,req:saved.req});
          const freshWorkspace=found ? null : await call<Workspace>("cafe_workspace");
          const fresh=freshWorkspace?.cafe;
          if(stopped)return;
          if(found){setSale(found);setBill(null);saveBill(storageKey,null)}
          else if(freshWorkspace && fresh?.id===saved.c){
            setReviewRate(fresh);
            setLiveCatalog({rate:fresh.rate,rule:fresh.rule,rewards:freshWorkspace.rewards});
          }else setDenied(true);
        }catch(failure){if(!stopped)fail(failure)}
      }
      if(!stopped)setRestoring(null);
    }
    const timer=window.setTimeout(resume,0);
    return ()=>{stopped=true;window.clearTimeout(timer)};
  },[storageKey,cafe,workspace.outlets,fail]);

  const left = useLive(cafe && restoring === "reward" && !denied ? cafe.id : null, (id) => findOpenApproval(
    localStorage, workspace.user, id, outlets.map((item) => item.id),
    (ref) => call<Claim | null>("cafe_checkout_claim", { c: id, o: ref.outlet, req: ref.claim }),
  ), { every: 2500 });
  if (left.data && !left.data.open) {
    setRestoring(null);
    setError(left.data.ended);
  }

  const answer = useLive(liveClaim ?? null, (id) => call<Claim>("cafe_claim", { claim: id, op: "status" }), { every: 2200 });
  if (claim && answer.data?.id === claim.id && answer.data.status !== claim.status) setClaim(answer.data);
  if (!denied && [left.failure, answer.failure].some((failure) => failure !== null && failureKind(failure) === "no_access")) setDenied(true);

  useEffect(() => {
    if (claim && terminalClaimMessage(claim.status)) clearApprovalReference(localStorage, workspace.user, claim.c, claim.o);
  }, [claim, workspace.user]);

  useEffect(() => {
    if (claimApproved) posField.current?.focus();
  }, [claimApproved]);

  useEffect(() => {
    if (sale) recorded.current?.focus();
  }, [sale]);

  if (!cafe) return <Empty title="No restaurant open" description="Open your workspace first, then come back to Checkout." href="/protected" action="Open workspace" />;
  if (!outletObject) return <Empty title="No outlet to sell from" description="You are not assigned to an open outlet. Ask the owner to add you to one before you record a sale." />;

  if (denied) return (
    <VStack gap={8}>
      <PageHeader title="Checkout" />
      <Banner status="error" role="alert" title="Your access has changed" description="Stop here and keep the original receipt. Ask the owner to check Transactions and Recovery before you do anything else." />
    </VStack>
  );
  const lost = left.failure !== null && failureText(left.failure, stillChecking);
  const handoff = left.data?.open
    ? left.data.open.status === "approved"
      ? { waiting: false, title: "Approved reward without a receipt", text: "The points are held. Keep the original receipt. Ask the owner to open Recovery and complete or release this reward before you start again." }
      : { waiting: true, title: "Pending approval", text: "Keep the receipt and wait for the customer to answer on their phone. Do not start another request." }
    : lost ? { waiting: false, title: "Could not check for an open reward", text: "Keep the original receipt and ask the owner to check Recovery. Then check again here." } : null;
  if (handoff) return (
    <VStack gap={8}>
      <PageHeader title="Checkout" />
      <VStack gap={4}>
        <Banner status={handoff.waiting ? "info" : "warning"} role="status" title={handoff.title} description={handoff.text} />
        {lost && <Text as="p" color="secondary">{lost}</Text>}
        <HStack gap={2} wrap="wrap">
          {cafe.role === "owner" && <Button variant="primary" label="Open Recovery" href="/protected/owner/recovery" />}
          <Button variant={cafe.role === "owner" ? "secondary" : "primary"} label="Check again" isLoading={busy === "check"} onClick={() => void run("check", left.check)} />
        </HStack>
      </VStack>
    </VStack>
  );
  if (restoring) return <VStack gap={8}><PageHeader title="Checkout" />{left.failure === null && <Spinner label="Checking for an unfinished sale" />}</VStack>;

  /** Marks the fields that need attention and moves to the first one. */
  function flag(found: Partial<Record<Field, string>>) {
    setProblems(found);
    const fields: [Field, React.RefObject<HTMLElement | null>][] = [["orders", ordersField], ["phone", phoneField], ["name", nameField], ["email", emailField], ["consent", consentField], ["receipt", receiptField], ["date", dateField], ["series", seriesField]];
    const first = fields.find(([field]) => found[field]);
    const element = first?.[1].current;
    (element?.matches("input") ? element : element?.querySelector("input"))?.focus();
    return Boolean(first);
  }
  const settle = (field: Field) => setProblems((current) => ({ ...current, [field]: undefined }));
  if (problems.orders && asked.isAnswered) settle("orders");
  const unanswered = asked.isAnswered ? {} : { orders: "Tick the orders on this bill, or say that it is another bill." };
  const status = (field: Field) => problems[field] ? { type: "error" as const, message: problems[field] } : undefined;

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
    setProblems({});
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
    setPaidOrders([]);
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
      fail(failure);
    } finally {
      operation.current = false;
      setBusy("");
    }
  }

  function lookup(event: FormEvent) {
    event.preventDefault();
    const number = phoneNumber(phone);
    if (flag(number ? {} : { phone: "Enter a 10-digit Indian mobile number." }) || !number) return;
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
        if (result) window.requestAnimationFrame(() => amountField.current?.focus());
      } catch (failure) {
        if (lookupVersion.current === version) throw failure;
      }
    });
  }

  function register(event: FormEvent) {
    event.preventDefault();
    const number = phoneNumber(phone);
    if (!cafe || !number) return;
    if (flag({
      ...(name.trim() ? {} : { name: "Enter the customer’s name." }),
      ...(!email.trim() || isEmail(email) ? {} : { email: "Enter a full email address, or leave this empty." }),
      ...(consent ? {} : { consent: "Tick this once the customer agrees to join." }),
    })) return;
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
    if (!claimDraft && flag(unanswered)) return;
    const request = claimDraft ?? {
      c: cafe.id, o: outlet, customer: customer.id, version: selected.version, amount, req: newId(), rule: activeRule,
    };
    try {
      if(!saveApprovalReference(localStorage,workspace.user,cafe.id,outlet,request.req))throw Error();
    }catch{
      setError("This browser is blocking saved data, so an approval could be lost if the tab closes. Allow site data for this page, then ask again.");
      return;
    }
    setClaimDraft(request);
    void run("request", async () => {
      try {
        const response = await callOnce<Claim>("cafe_request_reward", request);
        setClaim(response);
        setClaimDraft(null);
      } catch (failure) {
        const kind=failureKind(failure);
        if (kind==="refused" || kind==="quote") {setClaimDraft(null);clearApprovalReference(localStorage,workspace.user,cafe.id,outlet)}
        if (kind==="quote") {
          try {
            const fresh=await call<Workspace>("cafe_workspace");
            if(fresh.cafe?.id===cafe.id)setLiveCatalog({rate:fresh.cafe.rate,rule:fresh.cafe.rule,rewards:fresh.rewards});
          } catch {}
          throw new Error("The rules changed. Review the updated rate, then ask for the reward again.");
        }
        throw failure;
      }
    });
  }

  function cancelClaim() {
    if (!claim) return;
    void run("cancel", async () => setClaim(await answer.act(() => call<Claim>("cafe_claim", { claim: claim.id, op: "cancel" }))));
  }

  function continueEarning() {
    setClaim(null);
    setReward("");
    setRedeem(false);
    setError("");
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
        // Without a sign-in or access nothing can be asked. The receipt stays kept, with the same request id.
        if(!["unknown","refused","quote"].includes(kind))throw failure;
        try{result=await check()}catch(checkError){
          if(failureKind(checkError)==="no_access")throw checkError;
          throw Error("We do not know yet whether this receipt was saved, so its status is unknown. Retry the same receipt to check. It will not be recorded twice.");
        }
        // An order arrived, or was paid, while the bill was typed. The question comes back with everything else as it was.
        if(!result && customer && failure instanceof ApiError && failure.code==="CHECK_ORDERS"){
          setBill(null);
          saveBill(storageKey,null);
          throw failure;
        }
        if(!result){
          if(kind!=="quote" || unchanged.claim){
            if(kind==="refused")setMayEditBill(true);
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
    const daily = outletObject?.numbering === "daily";
    if (flag({
      ...unanswered,
      ...(receipt.trim() ? {} : { receipt: "Enter the POS receipt number." }),
      ...(!daily || (date && date <= todayIST()) ? {} : { date: "Enter the business date from the POS. It cannot be after today." }),
      ...(!daily || /^[A-Z0-9_-]{1,20}$/.test(series) ? {} : { series: "Enter the series from the POS: letters, digits, hyphens or underscores." }),
    })) return;
    setPaidOrders(asked.ticked.map((order) => order.number));
    record({
      c: cafe.id, o: outlet, customer: customer.id, req: newId(), receipt_no: receipt.trim(), amount, rule: activeRule,
      ...(claimApproved && claim ? { claim: claim.id } : {}),
      ...(daily ? { series, business_day: date } : {}),
      ...asked.params(),
    });
  }

  const firstName = customer?.name.trim().split(/\s+/)[0];
  const rewards = activeRewards.filter((item) => item.active);
  const rate = reviewRate?.rate ?? activeRate;
  const earning = advice ? 0 : sale?.earned ?? (bill && reviewRate ? previewPoints(bill.amount, reviewRate.rate) : bill && bill.rule === activeRule ? previewPoints(bill.amount, activeRate) : estimate);
  const using = sale ? (sale.spent ? { cost: sale.spent, item: sale.item } : null) : claim && activeClaim ? claim : redeem && selected ? selected : null;
  const problem = error && <Notice>{error}</Notice>;
  const working = Boolean(busy);
  const missing = redeem && !selected && !claim;

  const balances = confirmedBalance && (
    <VStack key={sale?.customer ?? customer?.id} as="section" gap={2} aria-label="Points balance">
      <Text weight="semibold">{(sale?.name ?? customer?.name)?.trim().split(/\s+/)[0]}’s points</Text>
      <MetadataList orientation="horizontal">
        <MetadataListItem label="Available"><Rolling value={confirmedBalance.available} /></MetadataListItem>
        <MetadataListItem label="Pending"><Rolling value={confirmedBalance.pending} /></MetadataListItem>
        <MetadataListItem label="Held"><Rolling value={confirmedBalance.reserved} /></MetadataListItem>
      </MetadataList>
    </VStack>
  );

  const recordedView = sale && (
    <VStack as="section" gap={6} ref={recorded} {...step} aria-label="Saved sale">
      <Banner status="success" title="Loyalty recorded" description={sale.earned ? `${pointsText(sale.earned)} for ${sale.name}, usable from tomorrow (IST).` : `This receipt earned no points for ${sale.name} at the current rate.`} />
      <MetadataList>
        <MetadataListItem label="Receipt">{sale.receipt}</MetadataListItem>
        <MetadataListItem label="Customer">{sale.name}</MetadataListItem>
        <MetadataListItem label="Points earned">{figure(sale.earned)}</MetadataListItem>
        {paidOrders.length > 0 && <MetadataListItem label="Orders paid">{paidOrders.join(", ")}</MetadataListItem>}
        {sale.spent > 0 && <MetadataListItem label="Points used">{figure(sale.spent)}{sale.item && ` for ${sale.item}`}</MetadataListItem>}
      </MetadataList>
      {stacked && balances}
      <HStack gap={2} wrap="wrap">
        <Button variant="primary" size="lg" label="Start next sale" onClick={nextSale} />
        <Button size="lg" label="See transactions" href="/protected/transactions" />
      </HStack>
    </VStack>
  );

  const rateReview = bill?.review === "quote" && reviewRate ? reviewRate : null;
  const billView = bill && (
    <VStack as="section" gap={6} {...step} aria-label="Unconfirmed receipt" aria-busy={working}>
      <Banner
        status={working ? "info" : "warning"} role="status"
        title={working ? "Saving receipt" : rateReview ? "Not saved yet: the rate changed" : "This receipt is not confirmed"}
        description={rateReview ? `The rules changed before this sale was saved. At ${pointsText(rateReview.rate)} per ₹100, this receipt earns ${pointsText(previewPoints(bill.amount, rateReview.rate))}.` : !working && !error ? "If the last save was interrupted, retry the same receipt. It will not be recorded twice." : undefined}
      />
      <MetadataList>
        <MetadataListItem label="Receipt">{bill.receipt_no}</MetadataListItem>
        <MetadataListItem label="Paid subtotal">{money(bill.amount)}</MetadataListItem>
      </MetadataList>
      {problem}
      <HStack gap={2} wrap="wrap">
        {rateReview
          ? <Button variant="primary" size="lg" label="Confirm and save this receipt" isLoading={working} onClick={() => record(confirmBillForCurrentRules(bill, rateReview.rule, newId()))} />
          : <Button variant="primary" size="lg" label="Retry same receipt" isLoading={working} onClick={() => record(bill, true)} />}
        {!rateReview && mayEditBill && (customer
          ? <Button size="lg" label="Edit receipt details" isDisabled={working} onClick={() => { setBill(null); setMayEditBill(false); saveBill(storageKey, null); window.requestAnimationFrame(() => receiptField.current?.focus()); }} />
          : <Button size="lg" label="Clear unsaved receipt" isDisabled={working} onClick={nextSale} />)}
      </HStack>
      {mayEditBill && !customer && bill.claim && (cafe.role === "owner"
        ? <Link href="/protected/owner/recovery">Resolve the approved reward in Recovery before you start another sale.</Link>
        : <Text as="p">Ask the owner to resolve the approved reward in Recovery before you start another sale.</Text>)}
    </VStack>
  );

  const claimView = claim && (
    <VStack gap={4} role="status" aria-label="Reward approval" {...step}>
      <Banner
        status={claimWaiting ? "info" : claimApproved ? "success" : "warning"}
        title={claimTitles[claim.status]}
        description={claimWaiting ? `Ask ${firstName} to open their loyalty account and approve ${claim.item} within three minutes. Do not add the free item to the POS before they approve.`
          : claimApproved ? `Customer approved ${claim.item}. Add one free item to the POS, take payment there, then enter the receipt below.`
          : terminalClaimMessage(claim.status)?.text}
        endContent={claimWaiting ? <Countdown expires={claim.expires} /> : undefined}
      />
      {claimWaiting && answer.failure !== null && <Text as="p" color="secondary">{failureText(answer.failure, stillChecking)}</Text>}
      {!claimApproved && problem}
      {claim.status === "completed" ? <HStack><Button variant="primary" label="Start next sale" onClick={nextSale} /></HStack>
        : claimWaiting ? <HStack><Button label="Cancel request" isLoading={busy === "cancel"} isDisabled={working && busy !== "cancel"} onClick={cancelClaim} /></HStack>
        : !activeClaim && <HStack><Button variant="primary" label="Continue without this reward" onClick={continueEarning} /></HStack>}
      {claimApproved && (cafe.role === "owner"
        ? <Link href="/protected/owner/recovery">Cannot finish this sale? Resolve it in Recovery</Link>
        : <Text as="p" color="secondary">If you cannot finish this sale, ask the owner to resolve the held points.</Text>)}
    </VStack>
  );

  const customerView = customer && (
    <>
      <Divider />
      <HStack as="section" aria-label="Customer" {...step}>
        <HStack gap={3} vAlign="center">
          <Avatar name={customer.name} size="lg" tooltip={false} aria-hidden="true" />
          <VStack gap={0.5}>
            <Heading level={2}>{customer.name}</Heading>
            <Text color="secondary">Mobile ending {customer.last4}. {customer.linked ? "Can approve rewards." : "Account not linked."}</Text>
          </VStack>
        </HStack>
      </HStack>
      {stacked && balances}
      {customer.code && (
        <Card>
          <VStack gap={2}>
            <Text color="secondary">Linking code</Text>
            <Text type="display-3" wordBreak="break-all">{customer.code}</Text>
            <Text as="p">Show this to {firstName} in person. It works once and expires in 15 minutes. They open <Link href="/my/link">/my/link</Link>, verify their email and enter it. After that they can approve rewards on their phone.</Text>
          </VStack>
        </Card>
      )}
      <BillOrders asked={asked} name={firstName ?? ""} problem={problems.orders} isDisabled={locked && asked.isAnswered} field={ordersField} />
      {advice && <VStack gap={4} {...step}>
        <Banner status={advice.isOpen ? "warning" : "info"} role="status" title={advice.title} description={advice.text} />
        <HStack gap={2} wrap="wrap">
          {advice.isOpen ? <Button variant="primary" size="lg" label="Open Orders" href="/protected/orders" /> : <Button variant="primary" size="lg" label="Start next sale" onClick={nextSale} />}
        </HStack>
      </VStack>}
      {!advice && <TextInput
        ref={amountField} label="Paid subtotal" size="lg" width="100%" startIcon={IndianRupee} inputMode="decimal" autoComplete="off" placeholder="0.00"
        description={`What they paid for food and drink, before GST. Leave out the free item.${asked.ticked.length ? ` The menu prices of ${asked.ticked.length === 1 ? "this order" : "these orders"} come to ${money(asked.ticked.reduce((sum, order) => sum + order.total, 0))}.` : ""}`}
        value={subtotal} isDisabled={locked} onChange={(value) => { setSubtotal(value); setReward(""); }}
        status={subtotal && amount === null ? { type: "error", message: "Enter an amount from ₹0.01 to ₹10,00,000, with up to two decimal places." } : undefined}
      />}
      {!advice && !claim && rewards.length > 0 && (customer.linked ? (
        <RadioList
          label="Reward" value={redeem ? reward : "none"} isDisabled={locked}
          status={missing ? { type: "warning", message: "The subtotal changed. Choose the reward again, or earn points only." } : undefined}
          onChange={(value: string) => {
            if (value === "none") return setRedeem(false);
            setReward(value);
            if (!redeem) { setRedeem(true); setReceipt(""); setSeries(""); setDate(todayIST()); }
          }}
        >
          <RadioListItem value="none" label="No reward, earn points only" />
          {rewards.map((item) => {
            const unavailable = customer.available < item.cost ? `Needs ${pointsText(item.cost - customer.available)} more` : amount === null ? "Enter the paid subtotal first" : amount < item.minimum ? `Needs a paid subtotal of ${money(item.minimum)}` : "";
            return (
              <RadioListItem
                key={item.version} value={item.version} isDisabled={Boolean(unavailable)} label={item.item}
                description={<Text type="supporting" color="inherit">{item.size}, with {money(item.minimum)} or more paid.{unavailable && ` ${unavailable}.`}</Text>}
                endContent={<Text color="inherit" hasTabularNumbers textWrap="nowrap">{pointsText(item.cost)}</Text>}
              />
            );
          })}
        </RadioList>
      ) : <Text as="p" color="secondary">To use a reward, {firstName} first links their account by email. This sale can still earn points.</Text>)}
      {redeem && !advice && !claim && selected && (
        <VStack gap={4}>
          <Text as="p">{firstName} approves this on their phone. {pointsText(selected.cost)} will be held once they do.</Text>
          {problem}
          <HStack><Button variant="primary" size="lg" label={claimDraft && !working ? "Retry same request" : "Request customer approval"} isLoading={busy === "request"} isDisabled={working && busy !== "request"} onClick={requestReward} /></HStack>
        </VStack>
      )}
      {claimView}
    </>
  );

  const daily = outletObject.numbering === "daily";
  const receiptView = showReceipt && (
    <VStack as="section" ref={posField} {...step} aria-label="POS receipt" gap={6}>
      <Divider />
      <PageSection title="Receipt" description="Take payment in the POS first, then copy the number from its receipt.">
        <form method="post" noValidate onSubmit={submitReceipt}>
          <VStack gap={4}>
            <Grid columns={{ minWidth: 200, repeat: "fit" }} gap={4}>
              <TextInput ref={receiptField} label="POS receipt number" isRequired size="lg" value={receipt} hasSpellCheck={false} autoComplete="off" status={status("receipt")} onChange={(value) => { setReceipt(limit(value, 64)); settle("receipt"); }} />
              {daily && <DateInput ref={dateField} label="Business date (IST)" isRequired size="lg" max={todayIST() as IsoDate} value={(date || undefined) as IsoDate | undefined} status={status("date")} onChange={(value) => { setDate(value ?? ""); settle("date"); }} />}
              {daily && <TextInput ref={seriesField} label="Receipt series" isRequired size="lg" value={series} placeholder="TILL1" autoCapitalize="characters" hasSpellCheck={false} autoComplete="off" status={status("series")} onChange={(value) => { setSeries(limit(value.toUpperCase(), 20)); settle("series"); }} />}
            </Grid>
            {problem}
            <HStack><Button type="submit" variant="primary" size="lg" label="Save loyalty sale" isDisabled={working} /></HStack>
          </VStack>
        </form>
      </PageSection>
    </VStack>
  );

  const entryView = (
    <>
      <form method="post" noValidate onSubmit={lookup}>
        <VStack gap={3}>
          <TextInput
            ref={phoneField} label="Mobile number" size="lg" width="100%" type="tel" inputMode="tel" autoComplete="off" hasAutoFocus placeholder="98765 43210"
            value={phone} isDisabled={locked || busy === "register"} status={status("phone")} onChange={(value) => { setPhone(value); clearLookup(); }}
          />
          <HStack><Button type="submit" size="lg" variant={customer || searched ? "secondary" : "primary"} label="Find customer" isLoading={busy === "lookup"} isDisabled={locked || (working && busy !== "lookup")} /></HStack>
        </VStack>
      </form>
      {!customer && !searched && problem}
      {searched && !customer && (
        <>
          <Divider />
          <PageSection title="New customer" description="No one has joined with this number yet.">
            <form method="post" noValidate onSubmit={register}>
              <VStack gap={4}>
                <Grid columns={{ minWidth: 220 }} gap={4}>
                  <TextInput ref={nameField} label="Customer name" isRequired hasAutoFocus autoComplete="off" value={name} isDisabled={working} status={status("name")} onChange={(value) => { setName(limit(value, 100)); settle("name"); }} />
                  <TextInput ref={emailField} label="Email" isOptional type="email" autoComplete="off" description="Used to make a code that links their account" value={email} isDisabled={working} status={status("email")} onChange={(value) => { setEmail(limit(value, 254)); settle("email"); }} />
                </Grid>
                <Card variant="muted">
                  <VStack gap={2}>
                    <Heading level={3}>Read this to the customer</Heading>
                    <Text as="p">{cafe.name} uses your name, mobile number and eligible bills to track points at its outlets. Joining is optional, and you can buy without joining. A verified email lets you see your points and approve rewards. To see or correct your information, leave the programme or have your details erased, ask the restaurant owner or use Account.</Text>
                  </VStack>
                </Card>
                <CheckboxInput ref={consentField} label="The customer agreed to join the loyalty programme." value={consent} isDisabled={working} status={status("consent")} onChange={(checked) => { setConsent(checked); settle("consent"); }} />
                {problem}
                <HStack><Button type="submit" variant="primary" size="lg" label="Add customer" isLoading={busy === "register"} /></HStack>
              </VStack>
            </form>
          </PageSection>
        </>
      )}
      {customerView}
      {receiptView}
      {customer && !showReceipt && !claim && !(redeem && selected) && problem}
    </>
  );

  return (
    <VStack gap={8}>
      <PageHeader title="Checkout">
        {outlets.length > 1
          ? <Selector label="Outlet" width={220} value={outlet} isDisabled={locked || busy === "register"} options={outlets.map((item) => ({ value: item.id, label: item.name }))} onChange={(value) => { if (!value || value === outlet) return; setOutlet(value); clearLookup(); }} />
          : <HStack vAlign="center" style={{ alignSelf: "center" }}><Text weight="semibold">{outletObject.name}</Text></HStack>}
      </PageHeader>
      <div ref={room}><Stack direction={stacked ? "vertical" : "horizontal"} gap={8} vAlign={stacked ? undefined : "start"}>
        <StackItem size="fill">
          <VStack gap={6} ref={flow}>{recordedView || billView || entryView}</VStack>
        </StackItem>
        <StackItem as="aside" aria-label="Points for this sale" className={stacked ? s.strip : undefined} style={stacked ? undefined : { width: 320, flexShrink: 0, position: "sticky", top: "var(--spacing-6)" }}>
          <MediaTheme mode="dark">
            <div className={s.stage} data-open={Boolean(sale?.spent)}>
              <div className={s.pictures}>
                <Image src="/landing/dome-closed.webp" width={1200} height={900} alt="" unoptimized loading="eager" />
                <Image src={`/landing/dome-${foodPicture(using?.item ?? "") === "coffee" ? "open" : "lifted"}.webp`} width={1200} height={900} alt="" unoptimized loading="eager" />
              </div>
              <VStack gap={stacked ? 0 : 4} className={s.text}>
                <Stack direction={stacked ? "horizontal" : "vertical"} gap={stacked ? 2 : 1} hAlign={stacked ? "between" : undefined} vAlign={stacked ? "center" : undefined}>
                  <Heading level={stacked ? 4 : 2} accessibilityLevel={2}>{sale ? "Points recorded" : "This sale earns"}</Heading>
                  <Text type={stacked ? "large" : "display-1"} weight={stacked ? "bold" : undefined} textWrap="nowrap" hasTabularNumbers><Rolling value={earning} /> {earning === 1 ? "point" : "points"}</Text>
                </Stack>
                <Text color="secondary">{pointsText(rate)} per ₹100 before GST</Text>
                {!stacked && using && <Text as="p"><Text weight="semibold">{pointsText(using.cost)}</Text> {sale ? "used" : claimApproved ? "held" : "to be used"} for {using.item}</Text>}
                {!stacked && balances && <><Divider />{balances}</>}
                {!stacked && <><Divider /><Text as="p" color="secondary">New points can be used from tomorrow (IST).{!customer && !sale && !bill && ` Points work at every ${cafe.name} outlet. Payment and receipts stay in your POS.`}</Text></>}
              </VStack>
            </div>
          </MediaTheme>
        </StackItem>
      </Stack></div>
    </VStack>
  );
}
