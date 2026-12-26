"use client";

import { useState } from "react";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Pagination } from "@astryxdesign/core/Pagination";
import { pixel, proportional, Table, useTableGroupedRows, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { useNarrow } from "@/components/layout/width";
import type { Sale } from "@/lib/api";
import { money } from "./format";
import { Status } from "./ui";

const dayName = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const figure = (value: number) => value.toLocaleString("en-IN");
const dayOf = (sale: Sale) => dayName.format(new Date(sale.at));

/** Points in and out. A figure is never split, so what the points were used for is separate text that may wrap. */
function Points({ sale, item }: { sale: Sale; item?: string | null }) {
  return (
    <VStack hAlign="end">
      <Text weight="semibold" hasTabularNumbers textWrap="nowrap">+{figure(sale.earned)}</Text>
      {sale.spent > 0 && <Text type="supporting" color="secondary" hasTabularNumbers textWrap="nowrap">−{figure(sale.spent)}</Text>}
      {sale.spent > 0 && item && <Text type="supporting" color="secondary" justify="end" wordBreak="break-word">{item}</Text>}
    </VStack>
  );
}

/**
 * The least each column can do with. What has a known length keeps this width, names and receipt numbers share the rest.
 * The first and last cell also hold the 24px edge of the table.
 */
const least = { at: 108, receipt: 170, name: 130, outlet: 120, eligible: 124, earned: 108, status: 128 };
const needs = Object.values(least).reduce((sum, width) => sum + width, 0);

/** Sales in day groups: a table where the page has room for seven columns, a list of the same rows where it has not. */
export function SalesTable({ sales, onSelect, selected }: { sales: Sale[]; onSelect: (sale: Sale) => void; selected?: string }) {
  const [box, narrow] = useNarrow(needs);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const grouped = useTableGroupedRows<Sale>({
    data: sales, groupBy: dayOf, collapsedGroups: closed, getRowKey: (sale) => sale.id,
    onToggleGroup: (day) => setClosed((current) => {
      const next = new Set(current);
      if (!next.delete(day)) next.add(day);
      return next;
    }),
    renderGroupHeader: (day) => <Text weight="semibold">{day}</Text>,
  });

  const list = () => (
    <VStack gap={6}>
      {[...new Set(sales.map(dayOf))].map((day) => (
        <List key={day} hasDividers edge="flush" header={<Text weight="semibold">{day}</Text>}>
          {sales.filter((sale) => dayOf(sale) === day).map((sale) => (
            <ListItem
              key={sale.id} align="start" isSelected={selected === sale.id} onClick={() => onSelect(sale)}
              label={<Text weight="semibold" wordBreak="break-word">{sale.receipt}</Text>}
              description={
                <VStack gap={1} hAlign="start">
                  <Text type="supporting" color="secondary" wordBreak="break-word">{[sale.name, clock.format(new Date(sale.at)), sale.outlet].join(", ")}</Text>
                  {sale.spent > 0 && sale.item && <Text type="supporting" color="secondary" wordBreak="break-word">Used points for {sale.item}</Text>}
                  {sale.status !== "completed" && <Status status={sale.status} />}
                </VStack>
              }
              endContent={<VStack hAlign="end"><Text hasTabularNumbers textWrap="nowrap">{money(sale.eligible)}</Text><Points sale={sale} /></VStack>}
            />
          ))}
        </List>
      ))}
    </VStack>
  );

  // The receipt number is an identifier: it wraps and is never shortened.
  const columns: TableColumn<Sale>[] = [
    { key: "at", header: "Time (IST)", width: pixel(least.at), renderCell: (sale) => <Text hasTabularNumbers textWrap="nowrap">{clock.format(new Date(sale.at))}</Text> },
    { key: "receipt", header: "Receipt", width: proportional(1.7, { minWidth: least.receipt }), renderCell: (sale) => <Link label={`View receipt ${sale.receipt}`} hasUnderline aria-expanded={selected === sale.id} onClick={() => onSelect(sale)}><Text color="inherit" wordBreak="break-all">{sale.receipt}</Text></Link> },
    { key: "name", header: "Customer", width: proportional(1.3, { minWidth: least.name }), renderCell: (sale) => <Text weight="semibold" wordBreak="break-word">{sale.name}</Text> },
    { key: "outlet", header: "Outlet", width: proportional(1.2, { minWidth: least.outlet }) },
    { key: "eligible", header: "Paid subtotal", align: "end", width: pixel(least.eligible), renderCell: (sale) => <Text hasTabularNumbers textWrap="nowrap">{money(sale.eligible)}</Text> },
    { key: "earned", header: "Points", align: "end", width: pixel(least.earned), renderCell: (sale) => <Points sale={sale} item={sale.item} /> },
    { key: "status", header: "Status", width: pixel(least.status), renderCell: (sale) => <Status status={sale.status} /> },
  ];
  return (
    <div ref={box}>
      {narrow ? list() : <Table data={grouped.data} idKey={grouped.idKey} columns={columns} plugins={{ grouped: grouped.plugin }} hasHover aria-label="Transaction results" />}
    </div>
  );
}

export function Pager({ page, next, disabled, onChange }: { page: number; next: boolean; disabled?: boolean; onChange: (page: number) => void }) {
  if (page === 0 && !next) return null;
  return (
    <HStack hAlign="end">
      <Pagination label="Result pages" variant="compact" page={page + 1} hasMore={next} isDisabled={disabled} onChange={(value) => onChange(value - 1)} />
    </HStack>
  );
}
