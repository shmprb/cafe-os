"use client";

import { useEffect, useState } from "react";
import { Activity as ActivityIcon } from "lucide-react";
import { call } from "@/lib/api";
import { Empty, FlowHeader, Notice } from "@/components/loyalty/ui";
import { dateTime, message } from "@/components/loyalty/format";
import { Pager } from "@/components/loyalty/sales";

type Event = { id: string; action: string; at: string; actor: string; outlet: string | null; subject: string; details: Record<string, unknown> };
const pretty = (label: string) => label.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());

export function Activity({ cafe }: { cafe: string }) {
  const [events, setEvents] = useState<Event[] | null>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let stopped = false;
    void call<Event[]>("cafe_audit", { c: cafe, page_no: page }).then(
      (rows) => { if (!stopped) setEvents(rows); },
      (failure) => { if (!stopped) setError(message(failure)); },
    );
    return () => { stopped = true; };
  }, [cafe, page, retry]);

  return <div className="loyal-view">
    <FlowHeader title="Activity" description="See who made changes to loyalty, rewards and account access." />
    <div className="loyal-stack">
      {error && <Notice>{error} <button className="loyal-btn-alt" onClick={() => { setError(""); setRetry((value) => value + 1); }}>Try again</button></Notice>}
      {!events && !error && <p role="status" className="loyal-muted">Loading audit events…</p>}
      {events?.length ? <section className="loyal-panel">
        <div className="loyal-table-wrap" tabIndex={0} role="region" aria-label="Audit events"><table className="loyal-table">
          <thead><tr><th scope="col">Event</th><th scope="col">Actor</th><th scope="col">Outlet</th><th scope="col">Time (IST)</th><th scope="col">Details</th></tr></thead>
          <tbody>{events.map((event) => <tr key={event.id}><td><strong>{pretty(event.action)}</strong></td><td>{event.actor}</td><td>{event.outlet || "Café-wide"}</td><td>{dateTime(event.at)}</td><td><details><summary className="loyal-btn-alt">View</summary><dl className="loyal-audit-details"><div><dt>Reference</dt><dd>{event.subject}</dd></div>{Object.entries(event.details ?? {}).map(([name, value]) => <div key={name}><dt>{pretty(name)}</dt><dd>{typeof value === "string" ? value : JSON.stringify(value)}</dd></div>)}</dl></details></td></tr>)}</tbody>
        </table></div>
      </section> : events && <Empty icon={ActivityIcon} title="No events on this page" description="Changes to your café workspace will appear in the activity log." />}
      {events && <Pager page={page} next={events.length === 25} onChange={(value) => { setEvents(null); setPage(value); }} />}
    </div>
  </div>;
}
