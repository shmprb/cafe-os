"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Gift, House, ReceiptText, UserRound } from "lucide-react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Pagination } from "@astryxdesign/core/Pagination";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Selector } from "@astryxdesign/core/Selector";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TopNavItem } from "@astryxdesign/core/TopNav";
import { PageHeader, PageSection } from "@/components/layout/page";
import { SignOut } from "@/components/layout/sign-out";
import { ApiError, call, type Claim, type Customer, type Reward, type Sale, type Workspace } from "@/lib/api";
import { Notice } from "@/components/loyalty/ui";
import { dateTime, message, money } from "@/components/loyalty/format";
import { cardLook, LoyaltyCard, Points, useProblems } from "@/features/marketing/shared";
import { Dome } from "@/components/layout/brand";
import { Feedback, Preferences, Referral, useClub, Vouchers } from "@/features/marketing/club";
import { ApprovalRequest, ApprovedReward } from "./approval";
import { PortalFrame } from "./frame";

export type PortalView = "home" | "rewards" | "history" | "account" | "link";
type Cafe = { id: string; name: string };
type PortalData = { customer: Customer; rewards: Reward[]; rate: number; claims: Claim[] };

const navigation = [
  { key: "home", title: "Home", icon: House },
  { key: "rewards", title: "Rewards", icon: Gift },
  { key: "history", title: "History", icon: ReceiptText },
  { key: "account", title: "Account", icon: UserRound },
] as const;

const points = (value: number) => `${value.toLocaleString("en-IN")} ${value === 1 ? "point" : "points"}`;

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
  const [failed, setFailed] = useState("");
  const [agreed, setAgreed] = useState("");
  const [code, setCode] = useState("");
  const [withdrawn, setWithdrawn] = useState(false);
  const { keep, passes, status, clear } = useProblems<"code">();
  const actionLock = useRef(false);
  const version = useRef(0);
  const pendingClaims = useRef(new Set<string>());
  const pendingCafe = useRef<string | undefined>(undefined);
  const cafeId = cafe?.id;
  const club = useClub((view === "home" || view === "account") ? cafeId : undefined);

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
          if (vanished) setFeedback("The reward request is no longer open. Ask staff if you still want the reward.");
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
    setFailed("");
    try {
      await action();
    } catch (failure) {
      setFailed(task);
      setFeedback(message(failure));
    } finally {
      actionLock.current = false;
      setBusy("");
    }
  }

  function linkCustomer(event: FormEvent) {
    event.preventDefault();
    const normalized = code.trim().toLowerCase();
    setFeedback("");
    if (!passes(/^(?:[0-9a-f]{32}|[0-9a-f]{64})$/.test(normalized) ? {} : { code: "The invitation code has 32 or 64 letters and digits. Enter all of it." })) return;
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
    void run(`${claim.id}:${op}`, async () => {
      let response: Claim;
      try {
        response = await call<Claim>("cafe_claim", { claim: claim.id, op });
      } catch (failure) {
        if (op === "approve" && failure instanceof ApiError && failure.code === "QUOTE_CHANGED") {
          pendingClaims.current.delete(claim.id);
          setData((current) => current ? { ...current, claims: current.claims.filter((record) => record.id !== claim.id) } : current);
          setFeedback("This reward request is no longer valid because the restaurant's rules changed. Ask staff to start a new request.");
          return;
        }
        throw failure;
      }
      if (response.status !== "requested") pendingClaims.current.delete(claim.id);
      setData((current) => current ? { ...current, claims: current.claims.map((record) => record.id === response.id ? response : record) } : current);
      if (response.status === "approved") setAgreed(response.id);
      const expected = op === "approve" ? "approved" : "declined";
      setFeedback(response.status === expected
        ? (op === "approve" ? "" : "Reward declined. Your points stay with you.")
        : response.status === "cancelled"
          ? "This reward request is no longer valid because the restaurant's rules changed. Ask staff to start a new request."
          : response.status === "expired"
            ? "This reward request expired. Ask staff if you still want the reward."
            : `This request is ${response.status}.`);
    });
  }

  const open = data?.claims.filter((claim) => claim.status === "requested" || claim.status === "approved") ?? [];
  const request = open.find((claim) => claim.status === "requested");
  const loading = cafe && !data && !error && (view === "home" || view === "rewards");

  return <PortalFrame
    home={path("home", cafeId)}
    navigation={navigation.map(({ key, title, icon }) => <TopNavItem key={key} label={title} icon={<Icon icon={icon} color="inherit" />} href={path(key, cafeId)} isSelected={view === key} />)}
    controls={view !== "link" && workspace.links.length > 1 && cafe && <Selector label="Restaurant" isLabelHidden width={176} value={cafe.id} options={workspace.links.map((item) => ({ value: item.id, label: item.name }))} onChange={(id) => id && router.replace(path(view, id))} />}
  >
    {view !== "link" && request && <ApprovalRequest key={request.id} claim={request} busy={busy} problem={failed.startsWith(request.id) ? feedback : ""} onDecide={decide} />}
    {view === "link" ? <VStack as="section" gap={6} maxWidth={480}>
      <PageHeader title="Link a restaurant" description="Ask staff for an invitation code. It works once and expires after 15 minutes." />
      <form method="post" onSubmit={linkCustomer} noValidate>
        <VStack gap={4}>
          {feedback && <Notice>{feedback}</Notice>}
          <TextInput ref={keep("code")} label="Invitation code" isRequired htmlName="code" autoComplete="one-time-code" autoCapitalize="none" hasSpellCheck={false} width="100%" value={code} status={status("code")} onChange={(value) => { clear(); setCode(value.slice(0, 64)); }} isDisabled={Boolean(busy)} />
          <Text as="p" color="secondary">You are signed in as {workspace.email}. The restaurant must have this email address for you. If the code fails, check the address with staff and ask for a new code.</Text>
          <HStack gap={2} wrap="wrap"><Button type="submit" variant="primary" label="Link restaurant" isLoading={Boolean(busy)} /><Button label="Account" href={path("account", cafeId)} /></HStack>
        </VStack>
      </form>
    </VStack> : <VStack gap={6}>
      {view !== "home" && <PageHeader title={view === "rewards" ? "Rewards" : view === "history" ? "Points history" : "Account"} />}
      {open.filter((claim) => claim.status === "approved").map((claim) => <ApprovedReward key={claim.id} claim={claim} fresh={agreed === claim.id} />)}
      {error && <Notice>{error}</Notice>}
      {feedback && !(request && failed.startsWith(request.id)) && <Notice tone="info">{feedback}</Notice>}
      {!cafe && view !== "account" && <EmptyState icon={<Dome size={56} />} headingLevel={view === "home" ? 1 : 2} title="No restaurant linked yet" description="Your points and rewards appear here after you link a restaurant. Ask its staff for an invitation code." actions={<Button variant="primary" label="Enter invitation code" href="/my/link" />} />}
      {loading && <Spinner label="Loading your points" />}
      {data && cafe && view === "home" && (club.profile || club.failed ? <Home cafe={cafe} data={data} club={club} source={source} /> : <Spinner label="Loading your points" />)}
      {data && view === "rewards" && <Rewards data={data} />}
      {cafe && view === "history" && <>
        {data && <Balance customer={data.customer} />}
        <Statement cafe={cafe.id} />
      </>}
      {view === "account" && <Grid columns={{ minWidth: 320, max: 2 }} gap={8}>
        {cafe && !withdrawn && (club.failed ? <Notice>{club.failed}</Notice> : club.profile ? <Preferences club={club} cafe={cafe.name} /> : <Spinner label="Loading your preferences" />)}
        <VStack gap={8}>
          <PageSection title="Your data and points" description={cafe ? `Requests go to ${cafe.name}. For a missing purchase or wrong points, ask its staff.` : "Link a restaurant to send it a request about your data."}>
            {cafe && <PrivacyForm cafe={cafe.id} name={cafe.name} unavailable={withdrawn} onWithdraw={() => { setData(null); setError(""); setWithdrawn(true); }} />}
          </PageSection>
          <PageSection title="Signed in as">
            <Text wordBreak="break-word">{workspace.email}</Text>
            <HStack gap={2} wrap="wrap"><Button label={cafe ? "Link another restaurant" : "Link a restaurant"} href={path("link", cafeId)} /><SignOut customer /></HStack>
          </PageSection>
        </VStack>
      </Grid>}
    </VStack>}
  </PortalFrame>;
}

function Home({ cafe, data, club, source }: { cafe: Cafe; data: PortalData; club: ReturnType<typeof useClub>; source: { invite?: string; focus?: string } }) {
  const { customer, rate } = data;
  const rewards = data.rewards.filter((reward) => reward.active).sort((a, b) => a.cost - b.cost);
  const ready = rewards.filter((reward) => reward.cost <= customer.available);
  const next = rewards.find((reward) => reward.cost > customer.available);
  return <Grid columns={{ minWidth: 320, max: 2 }} gap={8}>
    <VStack gap={6}>
      <LoyaltyCard level={1} name={cafe.name} brand={cardLook(club.profile?.brand)} member={customer.name} points={customer.available} goal={next} passed={[...new Set(ready.map((reward) => reward.cost))]} status={ready.length ? "Enough for every reward" : ""} />
      <HStack gap={3} vAlign="center" wrap="wrap"><Button label="See rewards" href={path("rewards", cafe.id)} /><Text>{ready.length ? `${ready.length} you can have now` : rewards.length ? "None in reach yet" : "None on offer yet"}</Text></HStack>
      <Held customer={customer} />
      <Text as="p" color="secondary">You earn {points(rate)} for every ₹100 paid. Points from today’s bills can be used from tomorrow, at any {cafe.name} outlet.</Text>
      <Vouchers club={club} />
    </VStack>
    <VStack gap={8}>
      {club.failed && <Notice>{club.failed}</Notice>}
      {club.profile && source.invite && <Referral club={club} invite={source.invite} />}
      {club.profile && <Feedback club={club} focus={!source.invite && source.focus === "feedback"} />}
      {club.profile && !source.invite && <Referral club={club} />}
    </VStack>
  </Grid>;
}

function Held({ customer }: { customer: Customer }) {
  if (!customer.reserved && !customer.pending) return null;
  return <VStack gap={1}>
    {customer.pending > 0 && <Text as="p"><Text weight="semibold">{customer.pending.toLocaleString("en-IN")} pending.</Text> You can use these tomorrow.</Text>}
    {customer.reserved > 0 && <Text as="p"><Text weight="semibold">{customer.reserved.toLocaleString("en-IN")} held.</Text> Set aside for an approved reward.</Text>}
  </VStack>;
}

function Balance({ customer }: { customer: Customer }) {
  return <VStack gap={2}>
    <HStack gap={2} vAlign="end"><Text type="display-1"><Points value={customer.available} /></Text><Text>{customer.available === 1 ? "point" : "points"} to use now</Text></HStack>
    <Held customer={customer} />
  </VStack>;
}

function Rewards({ data }: { data: PortalData }) {
  const have = data.customer.available;
  const rewards = data.rewards.filter((reward) => reward.active).sort((a, b) => a.cost - b.cost);
  const ready = rewards.filter((reward) => reward.cost <= have);
  const short = rewards.filter((reward) => reward.cost > have);
  return <VStack gap={8} maxWidth={720}>
    <Balance customer={data.customer} />
    {!rewards.length && <EmptyState icon={<Dome size={56} />} headingLevel={2} title="No rewards on offer" description="They appear here when the restaurant adds one." />}
    {ready.length > 0 && <PageSection title="You can have now" description="Tell staff which one you want before you pay. You approve it here.">
      <List hasDividers edge="flush">{ready.map((reward) => <RewardRow key={reward.version} reward={reward} />)}</List>
    </PageSection>}
    {short.length > 0 && <PageSection title={ready.length ? "Next" : "Collect points for"}>
      <List hasDividers edge="flush">{short.map((reward) => <RewardRow key={reward.version} reward={reward} have={have} />)}</List>
    </PageSection>}
  </VStack>;
}

function RewardRow({ reward, have }: { reward: Reward; have?: number }) {
  return <ListItem
    label={<HStack gap={4} vAlign="start"><StackItem size="fill"><Text weight="semibold">{reward.item}</Text></StackItem><Text weight="semibold" textWrap="nowrap" hasTabularNumbers>{points(reward.cost)}</Text></HStack>}
    description={<VStack gap={2}>
      <Text color="secondary">{reward.size}. Free on a paid subtotal of {money(reward.minimum)} or more.</Text>
      {have !== undefined && <ProgressBar label={`${(reward.cost - have).toLocaleString("en-IN")} points short`} value={have} max={reward.cost} />}
    </VStack>}
  />;
}

const statement: TableColumn<Sale>[] = [
  { key: "receipt", header: "Receipt", width: { type: "proportional", value: 1, minWidth: 120 }, renderCell: (sale) => <VStack gap={0.5}>
    <HStack gap={2} vAlign="center" wrap="wrap"><Text weight="semibold">{sale.receipt}</Text>{sale.status !== "completed" && <Badge variant={sale.status === "corrected" ? "info" : "error"} label={sale.status === "corrected" ? "Corrected" : "Reversed"} />}</HStack>
    <Text color="secondary">{sale.outlet}</Text>
    <Text color="secondary">{dateTime(sale.at)}</Text>
    {sale.spent > 0 && <Text color="secondary">{sale.item ?? "Reward"}, free</Text>}
  </VStack> },
  { key: "eligible", header: "Paid", align: "end", width: { type: "pixel", value: 104 }, renderCell: (sale) => <Text textWrap="nowrap" hasTabularNumbers hasStrikethrough={sale.status !== "completed"}>{money(sale.eligible)}</Text> },
  { key: "earned", header: "Points", align: "end", width: { type: "pixel", value: 88 }, renderCell: (sale) => <VStack gap={0.5} hAlign="end">
    <Text weight="semibold" textWrap="nowrap" hasTabularNumbers hasStrikethrough={sale.status !== "completed"}>+{sale.earned.toLocaleString("en-IN")}</Text>
    {sale.spent > 0 && <Text weight="semibold" textWrap="nowrap" hasTabularNumbers hasStrikethrough={sale.status !== "completed"}>−{sale.spent.toLocaleString("en-IN")}</Text>}
  </VStack> },
];

function Statement({ cafe }: { cafe: string }) {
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
  if (!sales) return <Spinner label="Loading your statement" />;
  const more = sales.length === 25;
  return <VStack gap={4} maxWidth={720}>
    {sales.length > 0 ? <Table data={sales} columns={statement} idKey="id" verticalAlign="top" /> : <EmptyState icon={<Dome size={56} />} headingLevel={2} title={page ? "No more receipts" : "No receipts yet"} description={page ? "Go back to the previous page." : "Each loyalty sale appears here once staff save the receipt."} />}
    {(page > 0 || more) && <Pagination label="Result pages" variant="compact" page={page + 1} hasMore={more} onChange={(value) => { setSales(null); setPage(value - 1); }} />}
  </VStack>;
}

const requests = [
  { value: "access", label: "Get a copy of my data" },
  { value: "correction", label: "Correct my personal data" },
  { value: "erasure", label: "Erase my data" },
  { value: "withdraw", label: "Withdraw from loyalty" },
] as const;
type RequestKind = (typeof requests)[number]["value"];

function PrivacyForm({ cafe, name, unavailable, onWithdraw }: { cafe: string; name: string; unavailable: boolean; onWithdraw: () => void }) {
  const [kind, setKind] = useState<RequestKind>("access");
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const lock = useRef(false);
  async function send() {
    if (lock.current) return;
    lock.current = true;
    setResult(null);
    setSending(true);
    try {
      const id = await call<string>("cafe_privacy", { c: cafe, op: kind });
      setResult({ ok: true, message: `Request sent. The restaurant can look it up with reference ${id}.` });
      if (kind === "withdraw") onWithdraw();
    } catch (failure) {
      setResult({ ok: false, message: message(failure) });
    } finally {
      lock.current = false;
      setSending(false);
      setConfirming(false);
    }
  }
  return <form method="post" onSubmit={(event) => { event.preventDefault(); if (unavailable) return; if (kind === "withdraw") setConfirming(true); else void send(); }}>
    <VStack gap={4}>
      <Selector label="Privacy request" width="100%" value={kind} options={[...requests]} onChange={(value) => { setKind(value as RequestKind); setResult(null); }} isDisabled={sending || unavailable} />
      {result && <Notice tone={result.ok ? "good" : "error"}>{result.message}</Notice>}
      <HStack><Button type="submit" variant={kind === "withdraw" ? "destructive" : "secondary"} label="Send privacy request" isLoading={sending} isDisabled={unavailable} /></HStack>
    </VStack>
    <AlertDialog
      isOpen={confirming} onOpenChange={setConfirming}
      title={`Withdraw from loyalty at ${name}?`}
      description="This removes your access to this restaurant here straight away. It deletes your vouchers, offer settings and feedback, and cancels a reward request waiting for approval."
      actionLabel="Withdraw" isActionLoading={sending} onAction={() => void send()}
    />
  </form>;
}
