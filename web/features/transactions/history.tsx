"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Drawer } from "@astryxdesign/core/Drawer";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { call, type Sale, type Workspace } from "@/lib/api";
import { limit } from "@/lib/validation/typed";
import { PageHeader } from "@/components/layout/page";
import { useNarrow } from "@/components/layout/width";
import { Empty, NotLoaded } from "@/components/loyalty/ui";
import { Pager, SalesTable } from "@/components/loyalty/sales";
import { step, useStepFocus } from "@/components/layout/step-focus";
import { SaleDetail } from "./sale-detail";

type IsoDate = NonNullable<React.ComponentProps<typeof DateInput>["value"]>;
const statuses = [
  { value: "all", label: "All statuses" }, { value: "completed", label: "Completed" },
  { value: "reversed", label: "Reversed" }, { value: "corrected", label: "Corrected" },
];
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
  const [failure, setFailure] = useState<unknown>(null);
  const [selected, setSelected] = useState<Sale | null>(null);
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [dayError, setDayError] = useState("");
  const endDay = useRef<HTMLInputElement>(null);
  // Three filters fit side by side from here. Below it the less used ones fold away.
  const [filters, narrow] = useNarrow(600);
  const area = useStepFocus();
  const showToast = useToast();

  useEffect(() => {
    if (!c) return;
    let stopped = false;
    void call<Sale[]>("cafe_history", params).then(
      (rows) => { if (!stopped) { setSales(rows); if (params.sale && rows[0]) { setSelected(rows[0]); setOpen(true); } } },
      (reason) => { if (!stopped) setFailure(reason); },
    );
    return () => { stopped = true; };
  }, [c, params]);

  if (!cafe) return <Empty title="No restaurant open" description="Open your workspace to see its transactions." href="/protected" action="Open workspace" />;
  const cafeId = cafe.id;

  function load(next: HistoryParams) {
    setSales(null);
    setFailure(null);
    setParams(next);
  }

  function search(event: FormEvent) {
    event.preventDefault();
    if (filter.start_day && filter.end_day && filter.start_day > filter.end_day) {
      setDayError("This is before the From date. Choose a later date.");
      endDay.current?.focus();
      return;
    }
    const clean = Object.fromEntries(Object.entries(filter).map(([field, value]) => [field, value.trim()]).filter(([, value]) => value));
    setOpen(false);
    load({ c: cafeId, ...clean, ...(onlyInitial && initial.customer ? { customer: initial.customer } : {}), page_no: 0 });
  }

  const applied = Boolean(params.o || params.start_day || params.end_day || params.search || (params.filter_status && params.filter_status !== "all"));

  function clear() {
    setFilter(emptyFilters);
    setOpen(false);
    load({ c: cafeId, ...(onlyInitial && initial.customer ? { customer: initial.customer } : {}), page_no: 0 });
  }

  const setDay = (field: "start_day" | "end_day", value?: string) => {
    setDayError("");
    setFilter({ ...filter, [field]: value ?? "" });
  };
  const only = params.sale ? "Showing one receipt." : params.customer ? "Showing one customer." : "";
  const scope = <>
    <Selector label="Outlet" width="100%" value={filter.o || "all"} options={[{ value: "all", label: "All outlets" }, ...workspace.outlets.map((outlet) => ({ value: outlet.id, label: outlet.name }))]} onChange={(value) => setFilter({ ...filter, o: !value || value === "all" ? "" : value })} />
    <DateInput label="From" width="100%" hasClear value={(filter.start_day || undefined) as IsoDate | undefined} onChange={(value) => setDay("start_day", value)} />
    <DateInput ref={endDay} label="To" width="100%" hasClear value={(filter.end_day || undefined) as IsoDate | undefined} status={dayError ? { type: "error", message: dayError } : undefined} onChange={(value) => setDay("end_day", value)} />
    <Selector label="Status" width="100%" value={filter.filter_status} options={statuses} onChange={(value) => setFilter({ ...filter, filter_status: value ?? "all" })} />
  </>;

  return (
    <VStack gap={6} ref={area}>
      <PageHeader title={owner ? "Transactions" : "My transactions"} description={owner ? undefined : "Sales you recorded at your outlets."} />
      <form ref={filters} method="post" noValidate onSubmit={search} aria-label="Filter transactions">
        <VStack gap={4}>
          <Grid columns={{ minWidth: 185, max: 5 }} gap={3}>
            <TextInput label="Receipt number" width="100%" value={filter.search} autoComplete="off" hasSpellCheck={false} onChange={(value) => setFilter({ ...filter, search: limit(value, 100) })} />
            {!narrow && scope}
          </Grid>
          {narrow && <Collapsible trigger="Outlet, dates and status" defaultIsOpen={false}><Grid columns={{ minWidth: 185 }} gap={3}>{scope}</Grid></Collapsible>}
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Button type="submit" label="Show transactions" />
            {applied && <Button variant="ghost" label="Clear filters" onClick={clear} />}
            {onlyInitial && <>
              {only && <Text color="secondary">{only}</Text>}
              <Button variant="ghost" label="All transactions" onClick={() => { setOnlyInitial(false); setOpen(false); setFilter(emptyFilters); load({ c: cafe.id, page_no: 0 }); }} />
            </>}
          </HStack>
        </VStack>
      </form>
      <VStack as="section" gap={6} aria-label="Results" {...step}>
      {failure !== null && <NotLoaded failure={failure} retry={() => load({ ...params })} />}
      {sales === null && failure === null && <Spinner label="Loading transactions" />}
      {sales && (sales.length
        ? <SalesTable sales={sales} selected={open ? selected?.id : undefined} onSelect={(sale) => { setSelected(sale); setOpen(true); }} />
        : <EmptyState headingLevel={2} title="No transactions found" description={applied || onlyInitial ? "Check the receipt number, or try another outlet, status or date range." : "Sales appear here as soon as they are saved in Checkout or an order is marked as paid."} />)}
      {sales && <Pager page={params.page_no} next={sales.length === 25} onChange={(page) => load({ ...params, page_no: page })} />}
      </VStack>
      <Drawer isOpen={open && Boolean(selected)} onOpenChange={(next) => { if (!next && !working) setOpen(false); }} label={selected ? `Receipt ${selected.receipt}` : "Receipt"} width={440} purpose="form" padding={6}>
        {selected && <SaleDetail
          key={selected.id} sale={selected} cafe={cafe.id} owner={owner} recoveryClaim={onlyInitial && selected.id === initial.sale ? initial.claim : undefined}
          onBusy={setWorking} onClose={() => setOpen(false)}
          onComplete={(text) => { setOpen(false); showToast({ body: text }); load({ ...params, sale: undefined }); setOnlyInitial(false); }}
        />}
      </Drawer>
    </VStack>
  );
}
