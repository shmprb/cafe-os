"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, ReceiptText, Search } from "lucide-react";
import { call, type Sale, type Workspace } from "@/lib/api";
import { Empty, FlowHeader, Notice, PanelTitle } from "@/components/loyalty/ui";
import { Pager, SalesTable } from "@/components/loyalty/sales";
import { message } from "@/components/loyalty/format";
import { SaleDetail } from "./sale-detail";

const emptyFilters = { o: "", start_day: "", end_day: "", search: "", filter_status: "all" };
type HistoryParams = { c: string; o?: string; start_day?: string; end_day?: string; search?: string; filter_status?: string; customer?: string; sale?: string; page_no: number };

export function TransactionHistory({ workspace, initial }: { workspace: Workspace; initial: { sale?: string; customer?: string; claim?: string } }) {
  const cafe = workspace.cafe;
  const c = cafe?.id;
  const owner = cafe?.role === "owner";
  const [filter, setFilter] = useState(emptyFilters);
  const [onlyInitial, setOnlyInitial] = useState(Boolean(initial.sale || initial.customer));
  const [params, setParams] = useState<HistoryParams>(() => ({ c: c ?? "", ...(initial.sale ? { sale: initial.sale } : {}), ...(initial.customer ? { customer: initial.customer } : {}), page_no: 0 }));
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Sale | null>(null);
  const [notice, setNotice] = useState("");
  const detail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!c) return;
    let stopped = false;
    void call<Sale[]>("cafe_history", params).then(
      (rows) => { if (!stopped) { setSales(rows); if (params.sale && rows[0]) setSelected(rows[0]); } },
      (failure) => { if (!stopped) setError(message(failure)); },
    );
    return () => { stopped = true; };
  }, [c, params]);

  useEffect(() => {
    if (selected) detail.current?.focus();
  }, [selected]);

  if (!cafe) return <div className="loyal-view"><Empty title="Choose a café workspace" description="Choose a café to see its loyalty transactions." href="/protected" action="Open workspace" /></div>;
  const cafeId = cafe.id;

  function load(next: HistoryParams) {
    setSales(null);
    setError("");
    setParams(next);
  }

  function search(event: FormEvent) {
    event.preventDefault();
    if (filter.start_day && filter.end_day && filter.start_day > filter.end_day) {
      setError("Choose an end date on or after the start date.");
      return;
    }
    const clean = Object.fromEntries(Object.entries(filter).map(([field, value]) => [field, value.trim()]).filter(([, value]) => value));
    setSelected(null);
    load({ c: cafeId, ...clean, ...(onlyInitial && initial.customer ? { customer: initial.customer } : {}), page_no: 0 });
  }

  return <div className="loyal-view">
    <FlowHeader title={owner ? "Transactions" : "My transactions"} description={owner ? "Review receipts, rewards and any corrections across your café." : "Review loyalty receipts you recorded at your assigned outlets."} />
    <div className="loyal-stack">
      {notice && <Notice tone="good">{notice}</Notice>}
      {error && <Notice>{error} {error.includes("two-step") && <Link href="/auth/mfa">Verify sign-in</Link>}</Notice>}
      {onlyInitial && <div><button className="loyal-btn-alt" onClick={() => { setOnlyInitial(false); setSelected(null); setFilter(emptyFilters); load({ c: cafe.id, page_no: 0 }); }}><ArrowLeft size={16} />All transactions</button></div>}
      {selected && <div ref={detail} tabIndex={-1}>
        <SaleDetail key={selected.id} sale={selected} cafe={cafe.id} owner={owner} recoveryClaim={onlyInitial && selected.id === initial.sale ? initial.claim : undefined}
          onClose={() => setSelected(null)} onComplete={(text) => { setSelected(null); setNotice(text); load({ ...params, sale: undefined }); setOnlyInitial(false); }} />
      </div>}
      <section className="loyal-panel">
        <PanelTitle icon={Search} title="Filter transactions">Search the POS receipt or choose a date range in IST.</PanelTitle>
        <form method="post" className="loyal-form" onSubmit={search}>
          <div className="loyal-field-grid">
            <label className="loyal-field">Receipt number<input className="loyal-input" value={filter.search} maxLength={100} onChange={(event) => setFilter({ ...filter, search: event.target.value })} /></label>
            <label className="loyal-field">Outlet<select className="loyal-input" value={filter.o} onChange={(event) => setFilter({ ...filter, o: event.target.value })}><option value="">All outlets</option>{workspace.outlets.map((outlet) => <option value={outlet.id} key={outlet.id}>{outlet.name}</option>)}</select></label>
            <label className="loyal-field">From date<input type="date" className="loyal-input" value={filter.start_day} onChange={(event) => setFilter({ ...filter, start_day: event.target.value })} /></label>
            <label className="loyal-field">Through date<input type="date" className="loyal-input" value={filter.end_day} onChange={(event) => setFilter({ ...filter, end_day: event.target.value })} /></label>
            <label className="loyal-field">Status<select className="loyal-input" value={filter.filter_status} onChange={(event) => setFilter({ ...filter, filter_status: event.target.value })}><option value="all">All statuses</option><option value="completed">Completed</option><option value="reversed">Reversed</option><option value="corrected">Corrected</option></select></label>
          </div>
          <div><button className="loyal-btn">Apply filters</button></div>
        </form>
      </section>
      {sales === null && !error && <p className="loyal-muted" role="status">Loading transactions…</p>}
      {sales && (sales.length ? <section className="loyal-panel loyal-form"><SalesTable sales={sales} onSelect={setSelected} /></section> :
        <Empty icon={ReceiptText} title="No transactions found" description="Try another receipt, outlet or date range." />)}
      {sales && <Pager page={params.page_no} next={sales.length === 25} onChange={(page) => load({ ...params, page_no: page })} />}
    </div>
  </div>;
}
