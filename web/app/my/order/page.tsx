import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { PageHeader } from "@/components/layout/page";
import { TableFrame, TableOrderPage } from "@/features/orders/table-order";
import { Notice } from "@/components/loyalty/ui";
import type { TableOrder } from "@/lib/api";

export const metadata = { title: "Order at your table" };

function OrderMessage({ message, unlinked = false }: { message: string; unlinked?: boolean }) {
  return <TableFrame>
    <VStack gap={4} maxWidth={640}>
      <PageHeader title="Order at your table" />
      <Notice>{message}</Notice>
      <HStack><Button variant={unlinked ? "primary" : "secondary"} label={unlinked ? "Enter invitation code" : "Go to my points"} href={unlinked ? "/my/link" : "/my"} /></HStack>
    </VStack>
  </TableFrame>;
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
    return <OrderMessage message="This table QR is unavailable. Ask staff for a new table link." />;
  }
  const { data, error } = await db.rpc("cafe_order_table", { p_token: token });
  if (error || !data) {
    const message = error?.message ?? "This table QR is unavailable.";
    if (message.includes("Link a verified")) return <OrderMessage unlinked message="Your account is not linked to this restaurant yet. Ask staff for an invitation code, link it, then scan the table QR again." />;
    return <OrderMessage message={message} />;
  }
  return <TableOrderPage token={token} initial={data as TableOrder} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  return <Suspense fallback={<TableFrame><Spinner label="Loading the menu" /></TableFrame>}><TableOrderContent query={searchParams} /></Suspense>;
}
