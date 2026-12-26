"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useAnimatedLayout, useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack, Layout, LayoutContent, LayoutHeader, LayoutPanel, VStack } from "@astryxdesign/core/Layout";
import { Link, LinkProvider } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { useHydrated } from "@/components/auth/use-hydrated";
import { Page, PageHeader } from "@/components/layout/page";
import { useNarrow } from "@/components/layout/width";
import { call, meaningOf } from "@/lib/api";
import { limit as limitText } from "@/lib/validation/typed";
import { RowKeys } from "./row-keys";
import { PurchaseTable } from "./tables";
import type { InboxBusiness, InboxData, InboxEnquiry } from "./types";
import { ActivityList, Detail, dateLabel, formatCount, shortDate, timeLabel, words } from "./ui";

type View = "enquiries" | "businesses" | "activity";
type Draft = { status: string; note: string };
type Notice = { at: string; text: string };
type Run = (at: string, op: string, params: Record<string, unknown>, message: string) => Promise<boolean>;
type Group<T> = [title: string, items: T[]];

const step = 40;
const topics: Record<string, string> = { invitation: "Wants an invitation", demo: "Wants a demo", support: "Needs help" };
const enquiryStatuses = [["new", "New"], ["in_review", "In review"], ["resolved", "Resolved"]];
const reviewStatuses = [["pending", "To review"], ["needs_changes", "Needs corrections"], ["reviewed", "Manually reviewed"]];
/** The list of records, 340px, beside a record that still has room for its form. */
const bothWidth = 760;

function useInbox(initial: InboxData) {
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const lock = useRef(false);
  const showToast = useToast();
  const run: Run = async (at, op, params, message) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(at);
    setNotice(null);
    let saved = false;
    try {
      if (op) {
        await call(op, params);
        saved = true;
      }
      setData(await call<InboxData>("cafe_founder_crm"));
      showToast({ body: message, uniqueID: "inbox" });
      return true;
    } catch (failure) {
      const meaning = meaningOf(failure);
      const not = op ? "Not saved" : "Not refreshed";
      if (saved) setNotice({ at, text: "Saved. Refresh to see the latest details." });
      else if (meaning === "no_access") setNotice({ at, text: `${not}. This account can no longer open the console.` });
      // The frame says when a sign-in has ended. What was typed stays here for afterwards.
      else if (meaning !== "signed_out" && meaning !== "two_step") setNotice({ at, text: failure instanceof Error ? failure.message : `${not}. Try again.` });
      return false;
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };
  return { data, busy, notice, run };
}

/** Rows and tabs move within the records already on this page. Nothing is fetched again. */
function HereLink({ onClick, ...props }: React.ComponentProps<"a">) {
  return <a {...props} {...{ to: undefined }} onClick={(event) => {
    onClick?.(event);
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.history.pushState(null, "", event.currentTarget.href);
  }} />;
}

function Problem({ at, notice }: { at: string; notice: Notice | null }) {
  if (notice?.at !== at) return null;
  return <Banner status="error" role="alert" title={notice.text} />;
}

function OutcomeForm({ at, noteLabel, noteHelp, action, options, saved, draft, busy, notice, onDraft, onSave }: {
  at: string; noteLabel: string; noteHelp: string; action: string; options: string[][]; saved: Draft; draft?: Draft;
  busy: string | null; notice: Notice | null; onDraft: (draft: Draft) => void; onSave: (draft: Draft) => void;
}) {
  const value = draft ?? saved;
  // Before the page can respond, the browser would submit this form itself and lose the note.
  const ready = useHydrated();
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave(value); }}>
      <VStack gap={4} hAlign="start">
        <RadioList label="Status" orientation="horizontal" value={value.status} isDisabled={!ready || busy === at} onChange={(status) => onDraft({ ...value, status })}>
          {options.map(([code, label]) => <RadioListItem key={code} value={code} label={label} />)}
        </RadioList>
        <TextArea label={noteLabel} description={noteHelp} width="100%" rows={3} value={value.note} isReadOnly={!ready || busy === at} onChange={(note) => onDraft({ ...value, note: limitText(note, 600) })} />
        <Problem at={at} notice={notice} />
        <Button type="submit" variant="primary" label={action} isLoading={busy === at} isDisabled={!ready || Boolean(busy) && busy !== at} />
      </VStack>
    </form>
  );
}

function RowGroup<T extends { id: string }>({ group: [title, items], motion, row }: { group: Group<T>; motion?: ReturnType<typeof useAnimatedLayout>; row: (item: T) => React.ReactNode }) {
  const [limit, setLimit] = useState(step);
  if (!items.length) return null;
  return (
    <VStack gap={1} hAlign="stretch">
      <List density="compact" edge="outset" animatedLayout={motion} header={<Heading level={4} accessibilityLevel={2}>{title} ({formatCount(items.length)})</Heading>}>{items.slice(0, limit).map(row)}</List>
      {items.length > limit && <HStack><Button variant="ghost" size="sm" label={`Show ${Math.min(step, items.length - limit)} more`} onClick={() => setLimit(limit + step)} /></HStack>}
    </VStack>
  );
}

function Reader({ title, subtitle, children }: { title: string; subtitle: React.ReactNode; children: React.ReactNode }) {
  return (
    <Page width="record">
      <VStack as="article" gap={6}>
        <VStack gap={1}>
          <Heading level={2} tabIndex={-1}>{title}</Heading>
          <Text as="p" color="secondary">{subtitle}</Text>
        </VStack>
        {children}
      </VStack>
    </Page>
  );
}

function EnquiryReader({ enquiry: e, form }: { enquiry: InboxEnquiry; form: React.ReactNode }) {
  const subject = encodeURIComponent(`Your Maître enquiry ${e.reference}`);
  return (
    <Reader title={e.name} subtitle={(topics[e.topic] ?? words(e.topic)) + (e.cafe_name ? ` for ${e.cafe_name}` : "")}>
      <VStack gap={2}>{e.message.split(/\n+/).map((line, index) => <Text as="p" key={index}>{line}</Text>)}</VStack>
      <MetadataList>
        <MetadataListItem label="Email"><Link href={`mailto:${e.email}?subject=${subject}`}>{e.email}</Link></MetadataListItem>
        {e.phone && <MetadataListItem label="Phone"><Link href={`tel:${e.phone.replace(/[^+\d]/g, "")}`}>{e.phone}</Link></MetadataListItem>}
        <MetadataListItem label="Received">{timeLabel(e.created_at)}</MetadataListItem>
        <MetadataListItem label="Reference">{e.reference}</MetadataListItem>
      </MetadataList>
      {form}
    </Reader>
  );
}

function BusinessReader({ business: b, form, busy, notice, run }: { business: InboxBusiness; form: React.ReactNode; busy: string | null; notice: Notice | null; run: Run }) {
  const plan = b.subscription;
  const at = "simulation:" + b.id;
  return (
    <Reader title={b.name} subtitle={<Link hasUnderline href={`/admin/businesses/${b.id}`}>Open business record</Link>}>
      <MetadataList>
        {b.profile ? (
          <>
            <MetadataListItem label="Legal name">{b.profile.legal_name}</MetadataListItem>
            <MetadataListItem label="Contact email">{b.profile.contact_email}</MetadataListItem>
            <MetadataListItem label="Contact phone">{b.profile.contact_phone || "Not given"}</MetadataListItem>
            <MetadataListItem label="Address">{b.profile.address || "Not given"}</MetadataListItem>
            <MetadataListItem label="GSTIN">{b.profile.gstin ? <Detail note="Format checked only. It has not been verified with GST records.">{b.profile.gstin}</Detail> : "Not given"}</MetadataListItem>
            <MetadataListItem label="Details saved">{timeLabel(b.profile.updated_at)}</MetadataListItem>
          </>
        ) : <MetadataListItem label="Business details">Not submitted. You can review them once the owner saves them on their Subscription page.</MetadataListItem>}
        <MetadataListItem label="Owner emails">{b.owners.length ? <VStack>{b.owners.map((email) => <Text key={email}>{email}</Text>)}</VStack> : "No active owner"}</MetadataListItem>
      </MetadataList>
      {form}
      <VStack as="section" gap={4} hAlign="start">
        <Heading level={3}>Billing rehearsal</Heading>
        <Text as="p">Local simulation is {b.simulation_enabled ? "on" : "off"}. When it is on, an owner who has saved their business details can rehearse buying a plan. No payment is taken.</Text>
        <Text as="p">{plan ? `Simulated plan: ${words(plan.plan_code)}, ${plan.status}. The period ${plan.status === "expired" ? "ended" : "ends"} on ${dateLabel(plan.current_period_end)}.` : "No simulated plan."}</Text>
        {b.purchases.length > 0 && <VStack width="100%"><PurchaseTable rows={b.purchases} /></VStack>}
        <Problem at={at} notice={notice} />
        <Button label={`${b.simulation_enabled ? "Disable" : "Enable"} local simulation`} isLoading={busy === at} isDisabled={Boolean(busy) && busy !== at}
          onClick={() => void run(at, "cafe_founder_simulation_opt_in", { c: b.id, enabled: !b.simulation_enabled }, "Local simulation updated.")} />
      </VStack>
    </Reader>
  );
}

export function Inbox({ initial }: { initial: InboxData }) {
  const { data, busy, notice, run } = useInbox(initial);
  const params = useSearchParams();
  const [filter, setFilter] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const root = useRef<HTMLDivElement | null>(null);
  const records = useRef<HTMLDivElement>(null);
  // A saved record glides to its new group. Rows do not move about while someone types a search.
  const glide = useAnimatedLayout({ containerRef: records });
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const motion = still || filter ? undefined : glide;
  const ready = useHydrated();
  const [box, narrow] = useNarrow(bothWidth);
  const frame = useCallback((element: HTMLDivElement | null) => { root.current = element; return box(element); }, [box]);

  const matches = (...values: (string | null | undefined)[]) => values.join(" ").toLowerCase().includes(filter.trim().toLowerCase());
  const enquiries = data.enquiries.filter((e) => matches(e.name, e.email, e.cafe_name, e.reference, words(e.status), e.topic));
  const businesses = data.businesses.filter((b) => matches(b.name, ...b.owners, b.profile?.contact_email, b.profile?.legal_name));
  const reviewOf = (b: InboxBusiness) => (b.profile ? (b.review?.status ?? "pending") : "unsubmitted");

  const enquiryGroups: Group<InboxEnquiry>[] = enquiryStatuses.map(([code, label]) => [label, enquiries.filter((e) => e.status === code)]);
  const businessGroups: Group<InboxBusiness>[] = [...reviewStatuses, ["unsubmitted", "Details not submitted"]].map(([code, label]) => [label, businesses.filter((b) => reviewOf(b) === code)]);

  const enquiryId = params.get("enquiry"), businessId = params.get("business"), asked = params.get("view");
  const view: View = businessId || asked === "businesses" ? "businesses" : asked === "activity" ? "activity" : "enquiries";
  const chosen = view === "businesses" ? data.businesses.find((b) => b.id === businessId) : data.enquiries.find((e) => e.id === enquiryId);
  const first = view === "businesses" ? businessGroups.flatMap((g) => g[1])[0] : enquiryGroups.flatMap((g) => g[1])[0];
  const open = chosen ?? first;
  const missing = Boolean(view === "businesses" ? businessId : enquiryId) && !chosen;

  // Without room for both, the list and the record take turns, so focus follows whichever is showing.
  const chosenId = chosen?.id;
  const lastRead = useRef(chosenId);
  useEffect(() => {
    if (lastRead.current === chosenId) return;
    const previous = lastRead.current;
    lastRead.current = chosenId;
    if (!narrow) return;
    if (chosenId) root.current?.querySelector<HTMLElement>("article h2")?.focus();
    else root.current?.querySelector<HTMLElement>(`li a[href$="${previous}"]`)?.focus();
  }, [chosenId, narrow]);

  const setDraft = (key: string, draft?: Draft) => setDrafts((all) => {
    const next = { ...all };
    if (draft) next[key] = draft; else delete next[key];
    return next;
  });
  async function save(at: string, op: string, target: Record<string, unknown>, draft: Draft, message: string) {
    if (await run(at, op, { ...target, new_status: draft.status, note: draft.note }, message)) setDraft(at);
  }
  // An owner's later change starts a fresh review, as the saved version no longer matches.
  const reviewKey = (b: InboxBusiness) => `review:${b.id}:${b.profile?.updated_at}`;

  function row(key: string, href: string, id: string, label: string, description?: React.ReactNode, end?: React.ReactNode) {
    return <ListItem key={id} itemKey={id} href={href} align="start" isSelected={!narrow && open?.id === id} label={<Text>{label}</Text>} description={description} endContent={drafts[key] ? <Badge variant="warning" label="Not saved" /> : end} />;
  }

  let reader: React.ReactNode = null;
  if (open && view === "enquiries") {
    const e = open as InboxEnquiry, at = "enquiry:" + e.id;
    reader = <EnquiryReader key={e.id} enquiry={e} form={
      <OutcomeForm at={at} noteLabel="Note" noteHelp="For founders only, up to 600 characters. Saving does not email the sender." action="Update enquiry" options={enquiryStatuses}
        saved={{ status: e.status, note: e.status_note ?? "" }} draft={drafts[at]} busy={busy} notice={notice} onDraft={(draft) => setDraft(at, draft)}
        onSave={(draft) => void save(at, "cafe_founder_enquiry_update", { eid: e.id }, draft, "Enquiry updated.")} />
    } />;
  } else if (open && view === "businesses") {
    const b = open as InboxBusiness, at = reviewKey(b);
    reader = <BusinessReader key={b.id} business={b} busy={busy} notice={notice} run={run} form={b.profile &&
      <OutcomeForm at={at} noteLabel="Review note" noteHelp="Up to 600 characters. The owner sees it only while the result is Needs corrections, so say what to change. If the owner saves their details again, the review starts over." action="Save review" options={reviewStatuses}
        saved={{ status: b.review?.status ?? "pending", note: b.review?.notes ?? "" }} draft={drafts[at]} busy={busy} notice={notice} onDraft={(draft) => setDraft(at, draft)}
        onSave={(draft) => void save(at, "cafe_founder_business_review", { c: b.id, profile_version: b.profile?.updated_at }, draft, "Business review saved.")} />
    } />;
  }

  const reading = narrow && Boolean(chosen);
  const count = (value: number) => <Badge label={formatCount(value)} />;
  const list = (
    <LinkProvider component={HereLink}>
      <RowKeys gap={4}>
        <TextInput label="Search enquiries and businesses" isLabelHidden type="search" startIcon="search" placeholder={view === "businesses" ? "Name or email" : "Name, email or reference"} value={filter} isReadOnly={!ready} autoComplete="off" hasSpellCheck={false} onChange={setFilter} />
        {missing && <Banner status="warning" role="alert" title="That record is not in the inbox. It may be inactive." />}
        {view === "enquiries"
          ? enquiryGroups.map((group) => <RowGroup key={group[0]} group={group} motion={motion} row={(e) => row("enquiry:" + e.id, "/founder?enquiry=" + e.id, e.id, e.name,
              <VStack><Text type="supporting" color="secondary" maxLines={1}>{e.cafe_name || topics[e.topic] || words(e.topic)}</Text><Text type="supporting" color="secondary" maxLines={1}>{e.message}</Text></VStack>,
              <Text type="supporting" color="secondary"><time dateTime={e.created_at}>{shortDate(e.created_at)}</time></Text>)} />)
          : businessGroups.map((group) => <RowGroup key={group[0]} group={group} motion={motion} row={(b) => row(reviewKey(b), "/founder?business=" + b.id, b.id, b.name, b.simulation_enabled ? "Simulation on" : undefined)} />)}
        {!first && (filter.trim()
          ? <EmptyState isCompact headingLevel={2} title="No matches" description={`Nothing here matches “${filter.trim()}”.`} />
          : view === "enquiries"
            ? <EmptyState isCompact headingLevel={2} title="No enquiries yet" description="Messages sent from the public page appear here." />
            : <EmptyState isCompact headingLevel={2} title="No active businesses yet" description="They appear here once an owner sets one up." />)}
      </RowKeys>
    </LinkProvider>
  );

  return (
    <Layout
      ref={frame}
      header={
        <LayoutHeader padding={0} hasDivider>
          <VStack gap={4} paddingInline={6} paddingBlockStart={6} paddingBlockEnd={reading ? 4 : 2}>
            <PageHeader title="Inbox" description="No staff, customer, loyalty or order data is shown here.">
              <Button label="Refresh" isLoading={busy === "inbox"} isDisabled={Boolean(busy) && busy !== "inbox"} onClick={() => void run("inbox", "", {}, "Up to date.")} />
            </PageHeader>
            <Problem at="inbox" notice={notice} />
            {reading && <LinkProvider component={HereLink}><HStack><Button size="sm" label="Back to list" href={view === "businesses" ? "/founder?view=businesses" : "/founder"} /></HStack></LinkProvider>}
          </VStack>
          {!reading && (
            // A tab has its own side padding, so this inset puts its label in line with the heading.
            <VStack paddingInline={3}>
              <LinkProvider component={HereLink}>
                <TabList aria-label="Inbox sections" value={view} onChange={() => {}}>
                  <Tab value="enquiries" href="/founder" label="Enquiries" endContent={count(enquiries.length)} />
                  <Tab value="businesses" href="/founder?view=businesses" label="Business reviews" endContent={count(businesses.length)} />
                  <Tab value="activity" href="/founder?view=activity" label="Activity" />
                </TabList>
              </LinkProvider>
            </VStack>
          )}
        </LayoutHeader>
      }
      start={view !== "activity" && !narrow ? <LayoutPanel ref={records} width={340} hasDivider padding={4} role="region" label="Records">{list}</LayoutPanel> : undefined}
      content={
        <LayoutContent key={view + (reading ? chosenId : "")} padding={6} tabIndex={view === "activity" ? 0 : undefined}>
          {view === "activity"
            ? <Page width="record"><VStack gap={2}><Text as="p" color="secondary">The latest 50 entries. Opening the inbox or a business record is listed in Overview.</Text><ActivityList activity={data.audit.map((a) => ({ id: a.id, action: a.action, occurred_at: a.created_at }))} empty="Nothing recorded yet. Enquiries, reviews and simulated plan changes appear here." /></VStack></Page>
            : narrow && !reading ? list : reader}
        </LayoutContent>
      }
    />
  );
}
