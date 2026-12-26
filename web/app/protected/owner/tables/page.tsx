import { Suspense } from "react";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { loadOwner } from "@/features/owner/access";
import { TablePanel } from "@/features/menu/table-panel";
import type { DiningTable } from "@/lib/api";

export const metadata = { title: "Tables & QR" };

async function TablesSettings() {
  const { cafe, outlets } = await loadOwner();
  const [db, requestHeaders] = await Promise.all([createClient(), headers()]);
  const { data, error } = await db.rpc("cafe_tables", { c: cafe.id });
  if (error || !data) return <p className="notice notice-error" role="alert">Could not load tables. Refresh to try again.</p>;
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const origin = `${requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https")}://${host}`;
  return <TablePanel cafe={cafe.id} outlets={outlets} tables={data as DiningTable[]} origin={origin} />;
}

export default function Page() {
  return (
    <>
      <header className="page-head"><div><h1 className="page-title">Tables &amp; QR</h1><p className="page-subtitle">Give each table a scannable ordering link.</p></div></header>
      <Suspense fallback={<p className="loading" role="status">Loading tables…</p>}><TablesSettings /></Suspense>
    </>
  );
}
