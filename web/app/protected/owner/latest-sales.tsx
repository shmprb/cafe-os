"use client";
import { Badge } from "@astryxdesign/core/Badge";
import type { TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { Rows } from "@/components/layout/rows";

type Sale = { id: string; receipt: string; name: string; outlet: string; at: string; earned: number; spent: number; status: string };
const points = (value: number) => <Text hasTabularNumbers>{value.toLocaleString("en-IN")}</Text>;
const columns: TableColumn<Sale>[] = [
  { key: "name", header: "Customer", renderCell: (sale) => <Text weight="semibold">{sale.name}</Text> },
  { key: "at", header: "Time" },
  { key: "receipt", header: "Receipt" },
  { key: "outlet", header: "Outlet" },
  { key: "earned", header: "Earned", align: "end", renderCell: (sale) => points(sale.earned) },
  { key: "spent", header: "Spent", align: "end", renderCell: (sale) => points(sale.spent) },
  { key: "status", header: "Status", renderCell: (sale) => <Badge variant={sale.status === "completed" ? "success" : "neutral"} label={sale.status[0].toUpperCase() + sale.status.slice(1)} /> },
];

export function LatestSales({ sales }: { sales: Sale[] }) {
  return <Rows data={sales} columns={columns} idKey="id" label="Latest sales" />;
}
