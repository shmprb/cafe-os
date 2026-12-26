import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { TableOrderPage } from "@/features/orders/table-order";
import { FlowHeader, Notice } from "@/components/loyalty/ui";
import type { TableOrder } from "@/lib/api";

export const metadata = { title: "Order at your table" };

function OrderMessage({ title, message }: { title: string; message: string }) {
  return (
    <div className="loyal-view order-page">
      <FlowHeader title={title} description="Table ordering">
        <Link className="loyal-btn-alt" href="/my">My loyalty</Link>
      </FlowHeader>
      <Notice>{message}</Notice>
      <div className="row">
        <Link className="loyal-btn-alt" href="/my/account">My account</Link>
        <Link className="loyal-btn-alt" href="/my/link">Link a café</Link>
      </div>
    </div>
  );
}

async function TableOrderContent({ query }: { query: Promise<{ t?: string }> }) {
  const { t } = await query;
  const token = typeof t === "string" ? t.trim().toLowerCase() : "";
  const db = await createClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims?.sub) {
    redirect("/auth/login?area=customer&next=" + encodeURIComponent("/my/order" + (token ? "?t=" + token : "")));
  }
  if (!/^[0-9a-f]{32}$/.test(token)) {
    return <OrderMessage title="Order at your table" message="This table QR is unavailable. Ask café staff for a new table link." />;
  }
  const { data, error } = await db.rpc("cafe_order_table", { p_token: token });
  if (error || !data) {
    const message = error?.message ?? "This table QR is unavailable.";
    return <OrderMessage title="Order at your table" message={message.includes("Link a verified") ? "Your account is not linked to this café yet. Ask café staff for an invitation code, then open Account to link it." : message} />;
  }
  return <TableOrderPage token={token} initial={data as TableOrder} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  return <Suspense fallback={<p className="loyal-portal-frame loyal-portal-body" role="status">Loading table ordering…</p>}><TableOrderContent query={searchParams} /></Suspense>;
}
