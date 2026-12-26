"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Link } from "@astryxdesign/core/Link";
import { Pagination } from "@astryxdesign/core/Pagination";
import { VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Table, pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { Fit, Rows } from "@/components/layout/rows";
import type { BusinessRow } from "./types";
import { Review, countOf, dateLabel, formatCount, moneyLabel, words } from "./ui";

/** The columns below, with 240px for a business name. */
const businessesWidth = 890;
const businesses: TableColumn<BusinessRow>[] = [
  {
    key: "name", header: "Business", width: proportional(3, { minWidth: 200 }),
    renderCell: (b) => (
      <VStack gap={0.5}>
        <Link href={`/admin/businesses/${b.id}`}>{b.name}</Link>
        {b.legal_name && b.legal_name !== b.name && <Text type="supporting" color="secondary">{b.legal_name}</Text>}
      </VStack>
    ),
  },
  { key: "review_status", header: "Manual review", width: pixel(170), renderCell: (b) => <Review status={b.review_status} /> },
  { key: "active", header: "Status", width: pixel(90), renderCell: (b) => <Text color={b.active ? "primary" : "secondary"}>{b.active ? "Active" : "Inactive"}</Text> },
  { key: "outlets", header: "Active outlets", width: pixel(120), align: "end", renderCell: (b) => <Text hasTabularNumbers>{formatCount(b.outlets)}</Text> },
  { key: "simulated_plan_status", header: "Simulated plan", width: pixel(130), renderCell: (b) => <Text color={b.simulated_plan_status ? "primary" : "secondary"}>{b.simulated_plan_status ? words(b.simulated_plan_status) : "None"}</Text> },
  { key: "created_at", header: "Registered", width: pixel(140), renderCell: (b) => <Text hasTabularNumbers>{dateLabel(b.created_at)}</Text> },
];

/** A table where every column fits, and rows with the same facts where they do not. */
export function BusinessTable({ rows }: { rows: BusinessRow[] }) {
  return (
    <Fit needs={businessesWidth} stacked={
      <List hasDividers edge="outset" aria-label="Businesses">
        {rows.map((b) => (
          <ListItem
            key={b.id}
            href={`/admin/businesses/${b.id}`}
            align="start"
            label={<Text>{b.name}</Text>}
            description={
              <VStack>
                {b.legal_name && b.legal_name !== b.name && <Text type="supporting" color="secondary">{b.legal_name}</Text>}
                <Text type="supporting" color="secondary">{b.active ? "Active" : "Inactive"}, {countOf(b.outlets, "active outlet")}</Text>
                <Text type="supporting" color="secondary">{b.simulated_plan_status ? `Simulated plan ${b.simulated_plan_status}` : "No simulated plan"}</Text>
                <Text type="supporting" color="secondary">Registered {dateLabel(b.created_at)}</Text>
              </VStack>
            }
            endContent={<Review status={b.review_status} />}
          />
        ))}
      </List>
    }>
      <Table data={rows} columns={businesses} idKey="id" hasHover aria-label="Businesses" />
    </Fit>
  );
}

// Each page link only knows what follows it, so the way back is remembered here as pages are opened.
const cameFrom = new Map<string, string>();

export function DirectoryPages({ current, first, next, older }: { current: string; first: string; next?: string; older: boolean }) {
  const router = useRouter();
  const [loading, start] = useTransition();
  function open(page: number) {
    const forward = page > (older ? 2 : 1);
    if (forward && next) cameFrom.set(next, current);
    start(() => router.push(forward && next ? next : (cameFrom.get(current) ?? first)));
  }
  return <Pagination label="Directory pages" variant="none" page={older ? 2 : 1} hasMore={Boolean(next)} isDisabled={loading} onChange={open} />;
}

type Purchase = { id: string; created_at: string; plan_name: string; amount_paise: number; status?: string };
const purchases: TableColumn<Purchase>[] = [
  { key: "created_at", header: "Date", renderCell: (p) => dateLabel(p.created_at) },
  { key: "plan_name", header: "Simulated purchase", renderCell: (p) => (p.status ? `${p.plan_name}, ${p.status}` : p.plan_name) },
  { key: "amount_paise", header: "Amount", align: "end", renderCell: (p) => <Text hasTabularNumbers>{moneyLabel(p.amount_paise)}</Text> },
];

export function PurchaseTable({ rows }: { rows: Purchase[] }) {
  return <Rows data={rows} columns={purchases} idKey="id" label="Simulated purchases" />;
}
