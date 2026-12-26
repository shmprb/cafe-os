import { Suspense } from "react";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { loadOwner } from "@/features/owner/access";
import { FailedPage, LoadingPage } from "@/features/owner/states";
import { TablePanel } from "@/features/menu/table-panel";
import type { DiningTable } from "@/lib/api";

export const metadata = { title: "Tables & QR" };

async function TablesSettings() {
  const { cafe, outlets } = await loadOwner();
  const [db, requestHeaders] = await Promise.all([createClient(), headers()]);
  const { data, error } = await db.rpc("cafe_tables", { c: cafe.id });
  if (error || !data) return <FailedPage title="Tables & QR">The tables did not load. Refresh the page to try again.</FailedPage>;
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const origin = `${requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https")}://${host}`;
  return <TablePanel cafe={cafe.id} name={cafe.name} outlets={outlets} tables={data as DiningTable[]} origin={origin} />;
}

export default function Page() {
  return <Suspense fallback={<LoadingPage title="Tables & QR" label="Loading tables" />}><TablesSettings /></Suspense>;
}
