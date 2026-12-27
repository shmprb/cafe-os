import { Suspense } from "react";
import { redirect } from "next/navigation";
import { explain } from "@/lib/failures";
import { createClient } from "@/lib/supabase/server";
import { whoIs } from "@/lib/supabase/who";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { PageHeader } from "@/components/layout/page";
import { TableFrame, TableOrderPage, TryAgain, type TableVisit } from "@/features/orders/table-order";
import { Notice } from "@/components/loyalty/ui";

export const metadata = { title: "Order at your table" };

/** Why the menu is not shown, and the one thing to do about it. */
function OrderMessage({ message, children }: { message: string; children?: React.ReactNode }) {
  return <TableFrame>
    <VStack gap={4} maxWidth={640}>
      <PageHeader title="Order at your table" />
      <Notice>{message}</Notice>
      <HStack gap={2} wrap="wrap">{children}<Button variant={children ? "ghost" : "secondary"} label="Go to my points" href="/my" /></HStack>
    </VStack>
  </TableFrame>;
}

async function TableOrderContent({ query }: { query: Promise<{ t?: string }> }) {
  const { t } = await query;
  const token = typeof t === "string" ? t.trim().toLowerCase() : "";
  const db = await createClient();
  const signIn = "/auth/login?area=customer&next=" + encodeURIComponent("/my/order" + (token ? "?t=" + token : ""));
  const who = await whoIs(db);
  if (!who) redirect(signIn);
  if (!/^[0-9a-f]{32}$/.test(token)) {
    return <OrderMessage message="This table link is not complete. Scan the QR code on the table again, or ask staff." />;
  }
  const { data, error } = await db.rpc("cafe_order_table", { p_token: token });
  if (data) return <TableOrderPage key={token} token={token} initial={data as TableVisit} />;
  // The database says which of these it is. Its own words are for staff, not for a guest.
  const { status } = explain(error ?? {});
  if (status === 401) redirect(signIn);
  if (status === 403) return <OrderMessage message="Your account is not linked to this restaurant yet. Ask staff for an invitation code, link it, then scan the table QR again.">
    <Button variant="primary" label="Enter invitation code" href="/my/link" />
  </OrderMessage>;
  if (status === 409) return <OrderMessage message="This table is not taking orders right now. Ask staff to take your order."><TryAgain /></OrderMessage>;
  console.error("The table page did not load", error?.code || "no code");
  return <OrderMessage message="The menu did not load. Check your connection and try again. If it keeps happening, ask staff to take your order."><TryAgain /></OrderMessage>;
}

export default function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  return <Suspense fallback={<TableFrame><Spinner label="Loading the menu" /></TableFrame>}><TableOrderContent query={searchParams} /></Suspense>;
}
