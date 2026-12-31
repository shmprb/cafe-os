"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Pagination } from "@astryxdesign/core/Pagination";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Selector } from "@astryxdesign/core/Selector";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { PageHeader, PageSection } from "@/components/layout/page";
import { SignOut } from "@/components/layout/sign-out";
import { ApiError, call, callOnce, meaningOf, type Claim, type Customer, type Reward, type Sale, type Workspace } from "@/lib/api";
import { useLive, type LiveState } from "@/lib/live";
import { cleanCode, limit } from "@/lib/validation/typed";
import { Notice } from "@/components/loyalty/ui";
import { dateTime, money, pointsText as points } from "@/components/loyalty/format";
import { cardLook, LoyaltyCard, Points, useProblems } from "@/features/marketing/shared";
import { Dome } from "@/components/layout/brand";
import { Feedback, Preferences, Referral, useClub, Vouchers, type ClubState, type Member } from "@/features/marketing/club";
import { ApprovalRequest, ApprovedReward } from "./approval";
import { useKeepFocus, usePageFocus } from "./focus";
import { explain, Loaded, staleLine } from "./freshness";
import { pages, pathTo, type PortalView, type Restaurant } from "./pages";
import s from "./portal.module.css";

type Cafe = Restaurant;
export type PortalData = { customer: Customer; rewards: Reward[]; rate: number; claims: Claim[] };
type Answer = "approve" | "decline";
/** How the last action ended. `claim` is the request it belongs to; `lost` is when its reply went missing. */
type Outcome = { text: string; bad?: boolean; claim?: string; lost?: { answer: Answer; at: number } };

const GONE = "The reward request is no longer open. Ask staff if you still want the reward.";
const CHANGED = "This reward request is no longer valid because the restaurant's rules changed. Ask staff to start a new request.";
const answered: Partial<Record<Claim["status"], string>> = {
  approved: "",
  declined: "Reward declined. Your points stay with you.",
  cancelled: CHANGED,
  expired: "This reward request expired. Ask staff if you still want the reward.",
};

/** A lost reply says nothing by itself. The next good check shows what happened, so the words follow it. */
function outcomeText({ text, claim, lost }: Outcome, live: LiveState<PortalData>) {
  if (!lost) return text;
  if (live.failure || live.at === null || live.at < lost.at) return "The connection dropped. Checking whether your answer was saved.";
  const now = live.data?.claims.find(({ id }) => id === claim);
  if (now?.status === "requested") return "Your answer was not saved. Choose again.";
  if (now) return "";
  return lost.answer === "decline" ? "The reward request is closed. Your points stay with you." : GONE;
}

export function Portal({ view, cafe, workspace, source, first }: {
  view: PortalView; cafe?: Cafe; workspace: Workspace; source: { c?: string; invite?: string; focus?: string };
  first: { points?: PortalData; club?: Member; history?: Sale[] };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [outcome, setOutcome] = useState<Outcome>();
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [code, setCode] = useState("");
  const [withdrawn, setWithdrawn] = useState(false);
  const { keep, passes, status, clear } = useProblems<"code">();
  const reading = cafe && !withdrawn && view !== "link" ? cafe.id : null;
  const live = useLive<PortalData>(reading, (c) => call("cafe_portal", { c }), { every: 3000, initial: first.points });
  const club = useClub(view === "home" || view === "account" ? reading : null, first.club);
  usePageFocus(view, live.data !== undefined);

  const ended = live.failure !== null && meaningOf(live.failure) === "no_access";
  const claims = ended ? [] : live.data?.claims ?? [];
  const request = claims.find((claim) => claim.status === "requested");
  const approved = claims.filter((claim) => claim.status === "approved");
  const stale = staleLine(live);
  const news = outcome ? outcomeText(outcome, live) : "";

  // A request that closes without an answer given here would otherwise just disappear.
  const waiting = claims.filter((claim) => claim.status === "requested").map((claim) => claim.id).join();
  const [seen, setSeen] = useState(waiting);
  if (live.data && !ended && waiting !== seen) {
    setSeen(waiting);
    if (seen && seen.split(",").some((id) => !answers[id] && !claims.some((claim) => claim.id === id))) setOutcome({ text: GONE });
  }
  const asking = request?.id;
  useKeepFocus(asking);
  // The list of restaurants in the frame still holds the one just left, so it is read again on the way out.
  useEffect(() => (withdrawn ? () => router.refresh() : undefined), [withdrawn, router]);

  async function linkCustomer(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const normalized = code.trim().toLowerCase();
    setOutcome(undefined);
    if (!passes(/^(?:[0-9a-f]{32}|[0-9a-f]{64})$/.test(normalized) ? {} : { code: "The recovery code has 32 or 64 letters and digits. Enter all of it." })) return;
    setBusy("link");
    try {
      // A code links one person once, so the same code can be sent again after a lost reply.
      const id = await callOnce<string>("cafe_link_customer", { code: normalized });
      const carry = new URLSearchParams();
      if (id === source.c && source.invite) carry.set("invite", source.invite);
      if (id === source.c && source.focus) carry.set("focus", source.focus);
      router.replace(pathTo("home", id) + (carry.size ? "&" + carry : ""));
      router.refresh();
    } catch (failure) {
      setOutcome({ bad: true, text: explain(failure, "The connection dropped before the answer came back. Check your internet connection, then send the same code again.") });
    } finally {
      setBusy("");
    }
  }

  async function decide(claim: Claim, answer: Answer) {
    if (busy) return;
    setBusy(`${claim.id}:${answer}`);
    setOutcome(undefined);
    setAnswers((all) => ({ ...all, [claim.id]: answer }));
    try {
      const reply = await live.act(() => call<Claim>("cafe_claim", { claim: claim.id, op: answer }));
      live.put((data) => ({ ...data, claims: data.claims.map((record) => record.id === reply.id ? reply : record) }));
      setOutcome({ text: answered[reply.status] ?? `This request is ${reply.status}.` });
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === "QUOTE_CHANGED") {
        live.put((data) => ({ ...data, claims: data.claims.filter((record) => record.id !== claim.id) }));
        setOutcome({ text: CHANGED });
      } else if (meaningOf(failure) === "unknown") {
        setOutcome({ claim: claim.id, bad: true, text: "", lost: { answer, at: Date.now() } });
      } else {
        setOutcome({ claim: claim.id, bad: true, text: explain(failure, "") });
      }
    } finally {
      setBusy("");
    }
  }

  if (view === "link") return <VStack as="section" gap={6}>
      <PageHeader title="Link a restaurant" description="Scan the café QR, verify your email and join with your name and mobile number." />
      <details>
        <summary>Recover an existing account with a recovery code</summary>
      <form method="post" onSubmit={(event) => void linkCustomer(event)} noValidate>
        <VStack gap={4}>
          {news && <Notice>{news}</Notice>}
          <TextInput ref={keep("code")} label="Recovery code" isRequired htmlName="code" autoComplete="one-time-code" autoCapitalize="none" hasSpellCheck={false} width="100%" value={code} status={status("code")} onChange={(value) => { clear(); setCode(limit(cleanCode(value), 64)); }} isDisabled={Boolean(busy)} />
          <Text as="p" color="secondary">You are signed in as {workspace.email}. The restaurant must have this email address for you. If the code fails, check the address with staff and ask for a new code.</Text>
          <HStack gap={2} wrap="wrap"><Button type="submit" variant="primary" label="Link restaurant" isLoading={Boolean(busy)} /><Button label="Account" href={pathTo("account", cafe?.id)} /></HStack>
        </VStack>
      </form>
      </details>
    </VStack>;

  const linked = ended ? undefined : cafe;
  return <>
    {request && <ApprovalRequest key={request.id} claim={request} busy={busy} problem={outcome?.claim === request.id ? news : ""} stale={stale} onDecide={(claim, answer) => void decide(claim, answer)} />}
    <VStack gap={6}>
      {view !== "home" && <PageHeader title={view === "rewards" ? "Rewards" : view === "history" ? "Points history" : "Account"} />}
      {approved.map((claim) => <ApprovedReward key={claim.id} claim={claim} fresh={answers[claim.id] === "approve"} />)}
      {ended && cafe && <Banner status="error" role="alert" title={`You no longer have access to ${cafe.name}`} description="Open your points again. If that does not help, ask its staff." endContent={<Button label="Go to my points" size="sm" onClick={() => { router.replace(pages.home.path); router.refresh(); }} />} />}
      {news && !(asking && outcome?.claim === asking) && <Notice tone="info">{news}</Notice>}
      {!cafe && view !== "account" && <EmptyState icon={<Dome size={56} />} headingLevel={view === "home" ? 1 : 2} title="No restaurant linked yet" description="Scan a café QR to join and see your points and rewards." actions={<Button variant="primary" label="How to join" href={pages.link.path} />} />}
      {linked && view === "home" && !live.data && <PageHeader title={linked.name} />}
      {linked && view === "home" && <Loaded live={live} loading="Loading your points" failed="Your points did not load">{(data) => <Home cafe={linked} data={data} club={club} source={source} />}</Loaded>}
      {linked && view === "rewards" && <Loaded live={live} loading="Loading your points" failed="Your rewards did not load">{(data) => <Rewards data={data} />}</Loaded>}
      {linked && view === "history" && <>
        <Loaded live={live} loading="Loading your points" failed="Your points did not load">{(data) => <Balance customer={data.customer} />}</Loaded>
        <Statement cafe={linked.id} first={first.history} />
      </>}
      {view === "account" && <Grid columns={{ minWidth: 320, max: 2 }} gap={8}>
        {linked && !withdrawn && <Loaded live={club.live} loading="Loading your preferences" failed="Your preferences did not load">{() => <Preferences club={club} cafe={linked.name} />}</Loaded>}
        <VStack gap={8}>
          <PageSection title="Your data and points" description={linked ? `Requests go to ${linked.name}. For a missing purchase or wrong points, ask its staff.` : "Link a restaurant to send it a request about your data."}>
            {linked && <PrivacyForm cafe={linked.id} name={linked.name} unavailable={withdrawn} act={live.act} onWithdraw={() => setWithdrawn(true)} />}
          </PageSection>
          <PageSection title="Signed in as">
            <Text wordBreak="break-word">{workspace.email}</Text>
            <HStack gap={2} wrap="wrap"><Button label={linked ? "Link another restaurant" : "Link a restaurant"} href={pathTo("link", linked?.id)} /><SignOut /></HStack>
          </PageSection>
        </VStack>
      </Grid>}
    </VStack>
    <div className={s.stale} role="status">{!request && stale && <Text color="secondary">{stale}</Text>}</div>
  </>;
}

function Home({ cafe, data, club, source }: { cafe: Cafe; data: PortalData; club: ClubState; source: { invite?: string; focus?: string } }) {
  const { customer, rate } = data;
  const rewards = data.rewards.filter((reward) => reward.active).sort((a, b) => a.cost - b.cost);
  const ready = rewards.filter((reward) => reward.cost <= customer.available);
  const next = rewards.find((reward) => reward.cost > customer.available);
  return <Grid columns={{ minWidth: 320, max: 2 }} gap={8}>
    <VStack gap={6}>
      <LoyaltyCard level={1} name={cafe.name} brand={cardLook(club.profile?.brand)} member={customer.name} points={customer.available} goal={next} passed={[...new Set(ready.map((reward) => reward.cost))]} status={ready.length ? "Enough for every reward" : ""} />
      <HStack gap={3} vAlign="center" wrap="wrap"><Button label="See rewards" href={pathTo("rewards", cafe.id)} /><Text>{ready.length ? `${ready.length} you can have now` : rewards.length ? "None in reach yet" : "None on offer yet"}</Text></HStack>
      <Held customer={customer} />
      <Text as="p" color="secondary">You earn {points(rate)} for every ₹100. Counter bills count before GST, and table orders count in full. Points from today’s bills can be used from tomorrow, at any {cafe.name} outlet.</Text>
      <Vouchers club={club} />
    </VStack>
    <VStack gap={8}>
      <Loaded live={club.live} loading="Loading your messages" failed="Your messages and vouchers did not load">{() => <>
        {source.invite && <Referral club={club} invite={source.invite} />}
        <Feedback club={club} focus={!source.invite && source.focus === "feedback"} />
        {!source.invite && <Referral club={club} />}
      </>}</Loaded>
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
  return <VStack gap={8}>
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
      {have !== undefined && <ProgressBar label={`${points(reward.cost - have)} short`} value={have} max={reward.cost} />}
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

const PAGE = 25;
function Statement({ cafe, first }: { cafe: string; first?: Sale[] }) {
  const [page, setPage] = useState(0);
  const live = useLive<Sale[]>(`${cafe}:${page}`, (key) => {
    const [c, number] = key.split(":");
    return call("cafe_my_history", { c, page_no: Number(number) });
  }, { every: 30000, initial: first });
  const more = live.data?.length === PAGE;
  return <VStack gap={4}>
    <Loaded live={live} loading="Loading your statement" failed="Your receipts did not load">{(sales) => sales.length > 0
      ? <Table data={sales} columns={statement} idKey="id" verticalAlign="top" />
      : <EmptyState icon={<Dome size={56} />} headingLevel={2} title={page ? "No more receipts" : "No receipts yet"} description={page ? "Go back to the previous page." : "Each loyalty sale appears here once staff save the receipt."} />}</Loaded>
    {(page > 0 || more) && <Pagination label="Result pages" variant="compact" page={page + 1} hasMore={more} onChange={(value) => setPage(value - 1)} />}
  </VStack>;
}

const requests = [
  { value: "access", label: "Get a copy of my data" },
  { value: "correction", label: "Correct my personal data" },
  { value: "erasure", label: "Erase my data" },
  { value: "withdraw", label: "Withdraw from loyalty" },
] as const;
type RequestKind = (typeof requests)[number]["value"];

function PrivacyForm({ cafe, name, unavailable, act, onWithdraw }: { cafe: string; name: string; unavailable: boolean; act: <R>(change: () => Promise<R>) => Promise<R>; onWithdraw: () => void }) {
  const [kind, setKind] = useState<RequestKind>("access");
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  async function send() {
    if (sending) return;
    setResult(null);
    setSending(true);
    try {
      const id = await act(() => call<string>("cafe_privacy", { c: cafe, op: kind }));
      setResult({ ok: true, message: `Request sent. The restaurant can look it up with reference ${id}.` });
      if (kind === "withdraw") onWithdraw();
    } catch (failure) {
      setResult({ ok: false, message: explain(failure, "The connection dropped. Send it again. The same request is never saved twice.") });
    } finally {
      setSending(false);
      setConfirming(false);
    }
  }
  return <form method="post" onSubmit={(event) => { event.preventDefault(); if (unavailable) return; if (kind === "withdraw") setConfirming(true); else void send(); }}>
    <VStack gap={4}>
      <Selector label="Privacy request" width="100%" value={kind} options={[...requests]} onChange={(value) => { setKind(value as RequestKind); setResult(null); }} isDisabled={sending || unavailable} />
      {result?.message && <Notice tone={result.ok ? "good" : "error"}>{result.message}</Notice>}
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
