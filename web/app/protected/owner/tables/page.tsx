import { Suspense } from "react";
import { headers } from "next/headers";
import { siteAddress } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { Page } from "@/components/layout/page";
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
  // A printed card outlives this visit, so it carries the site's own address whenever one is set.
  const origin = siteAddress() ?? `http://${requestHeaders.get("host") ?? "localhost:3000"}`;
  return <TablePanel cafe={cafe.id} name={cafe.name} outlets={outlets} tables={data as DiningTable[]} origin={origin} />;
}

export default function TablesPage() {
  return <Page><Suspense fallback={<LoadingPage title="Tables & QR" label="Loading tables" />}><TablesSettings /></Suspense></Page>;
}
