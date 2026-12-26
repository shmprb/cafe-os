"use client";

import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Pagination } from "@astryxdesign/core/Pagination";
import { Table, useTableGroupedRows, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import type { Sale } from "@/lib/api";
import { money } from "./format";
import { Status } from "./ui";

const dayName = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const figure = (value: number) => value.toLocaleString("en-IN");
const dayOf = (sale: Sale) => dayName.format(new Date(sale.at));

function Points({ sale }: { sale: Sale }) {
  return (
    <VStack hAlign="end">
      <Text weight="semibold" hasTabularNumbers>+{figure(sale.earned)}</Text>
      {sale.spent > 0 && <Text type="supporting" color="secondary" hasTabularNumbers>−{figure(sale.spent)} {sale.item}</Text>}
    </VStack>
  );
}

/** Sales in day groups: a table where there is room, a list of the same rows on a phone. */
export function SalesTable({ sales, onSelect, selected }: { sales: Sale[]; onSelect: (sale: Sale) => void; selected?: string }) {
  const narrow = useMediaQuery("(max-width: 767px)");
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

  if (narrow) return (
    <VStack gap={6}>
      {[...new Set(sales.map(dayOf))].map((day) => (
        <List key={day} hasDividers edge="flush" header={<Text weight="semibold">{day}</Text>}>
          {sales.filter((sale) => dayOf(sale) === day).map((sale) => (
            <ListItem
              key={sale.id} align="start" isSelected={selected === sale.id} onClick={() => onSelect(sale)}
              label={<Text weight="semibold" wordBreak="break-word">{sale.receipt}</Text>}
              description={
                <VStack gap={1} hAlign="start">
                  <Text type="supporting" color="secondary">{[sale.name, clock.format(new Date(sale.at)), sale.outlet].join(", ")}</Text>
                  {sale.status !== "completed" && <Status status={sale.status} />}
                </VStack>
              }
              endContent={<VStack hAlign="end"><Text hasTabularNumbers>{money(sale.eligible)}</Text><Points sale={sale} /></VStack>}
            />
          ))}
        </List>
      ))}
    </VStack>
  );

  const columns: TableColumn<Sale>[] = [
    { key: "at", header: "Time (IST)", renderCell: (sale) => <Text hasTabularNumbers textWrap="nowrap">{clock.format(new Date(sale.at))}</Text> },
    { key: "receipt", header: "Receipt", renderCell: (sale) => <Button size="sm" label={`View receipt ${sale.receipt}`} aria-expanded={selected === sale.id} onClick={() => onSelect(sale)}>{sale.receipt}</Button> },
    { key: "name", header: "Customer", renderCell: (sale) => <Text weight="semibold">{sale.name}</Text> },
    { key: "outlet", header: "Outlet" },
    { key: "eligible", header: "Paid subtotal", align: "end", renderCell: (sale) => <Text hasTabularNumbers>{money(sale.eligible)}</Text> },
    { key: "earned", header: "Points", align: "end", renderCell: (sale) => <Points sale={sale} /> },
    { key: "status", header: "Status", renderCell: (sale) => <Status status={sale.status} /> },
  ];
  return <Table data={grouped.data} idKey={grouped.idKey} columns={columns} plugins={{ grouped: grouped.plugin }} hasHover aria-label="Transaction results" />;
}

export function Pager({ page, next, disabled, onChange }: { page: number; next: boolean; disabled?: boolean; onChange: (page: number) => void }) {
  if (page === 0 && !next) return null;
  return (
    <HStack hAlign="end">
      <Pagination label="Result pages" variant="compact" page={page + 1} hasMore={next} isDisabled={disabled} onChange={(value) => onChange(value - 1)} />
    </HStack>
  );
}
