"use client";

import { useEffect, useState } from "react";
import { Collapsible, CollapsibleGroup } from "@astryxdesign/core/Collapsible";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { VStack } from "@astryxdesign/core/Layout";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { PageHeader, PageSection } from "@/components/layout/page";
import { dateIST } from "@/components/loyalty/format";
import { Pager } from "@/components/loyalty/sales";
import { NotLoaded } from "@/components/loyalty/ui";
import { step, useStepFocus } from "@/components/layout/step-focus";
import s from "@/features/owner/objects.module.css";
import { call } from "@/lib/api";
import { describe, detailRows, type AuditEvent } from "./log";

const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const dayName = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

function byDay(events: AuditEvent[]) {
  const days: { key: string; title: string; events: AuditEvent[] }[] = [];
  const now = new Date();
  const recent: Record<string, string> = { [dateIST(now)]: "Today", [dateIST(new Date(now.getTime() - 86400000))]: "Yesterday" };
  for (const event of events) {
    const at = new Date(event.at);
    const key = dateIST(at);
    if (days.at(-1)?.key !== key) days.push({ key, title: recent[key] ?? dayName.format(at), events: [] });
    days.at(-1)!.events.push(event);
  }
  return days;
}

export function Activity({ cafe }: { cafe: string }) {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const area = useStepFocus();

  useEffect(() => {
    let stopped = false;
    void call<AuditEvent[]>("cafe_audit", { c: cafe, page_no: page }).then(
      (rows) => { if (!stopped) setEvents(rows); },
      (reason) => { if (!stopped) setFailure(reason); },
    );
    return () => { stopped = true; };
  }, [cafe, page, retry]);

  return (
    <VStack gap={8} ref={area}>
      <PageHeader title="Activity" description="Changes made by your team and customers, newest first. Times are in IST." />
      <VStack as="section" gap={8} aria-label="Changes" {...step}>
      {failure !== null && <NotLoaded failure={failure} retry={() => { setFailure(null); setRetry((value) => value + 1); }} />}
      {!events && failure === null && <Spinner label="Loading activity" />}
      {events && byDay(events).map((day) => <PageSection key={day.key} title={day.title}>
        <div className={s.timeline}><CollapsibleGroup type="multiple" density="balanced">
          {day.events.map((event) => <div key={event.id} className={s.event}><Entry event={event} /></div>)}
        </CollapsibleGroup></div>
      </PageSection>)}
      {events?.length === 0 && (page
        ? <EmptyState headingLevel={2} title="Nothing older than this" />
        : <EmptyState headingLevel={2} title="Nothing yet" description="Receipts, rewards, menu changes and team changes are recorded here as they happen." />)}
      {events && <Pager page={page} next={events.length === 25} onChange={(value) => { setEvents(null); setPage(value); }} />}
      </VStack>
    </VStack>
  );
}

function Entry({ event }: { event: AuditEvent }) {
  const { actor, did, reason } = describe(event);
  return (
    <Collapsible value={event.id} trigger={
      <VStack gap={0.5}>
        <Text>{actor} <Text weight="semibold">{did}</Text>{event.outlet && ` at ${event.outlet}`}</Text>
        <Text color="secondary"><time dateTime={event.at}>{clock.format(new Date(event.at))}</time>{reason && `. Reason: ${reason}`}</Text>
      </VStack>
    }>
      <MetadataList>
        {[...detailRows(event), ["Reference", event.subject]].map(([name, value]) => <MetadataListItem key={name} label={name}>{value}</MetadataListItem>)}
      </MetadataList>
    </Collapsible>
  );
}
