import { Suspense } from "react";
import { redirect } from "next/navigation";
import { VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Page, PageHeader } from "@/components/layout/page";
import { createClient } from "@/lib/supabase/server";
import { loadWorkspace } from "@/lib/workspace";
import type { Order } from "@/features/orders/order";
import { OrdersPanel } from "@/features/orders/orders-panel";

export const metadata = { title: "Orders" };

/** The queue comes with the page, so it is there before the scripts are. When this read fails the screen reads it again itself. */
async function firstQueue(cafe: string, outlet?: string) {
  const { data } = outlet ? await (await createClient()).rpc("cafe_orders", { c: cafe, o: outlet }) : { data: null };
  return { orders: (data ?? undefined) as Order[] | undefined, at: Date.now() };
}

async function OrdersContent() {
  const workspace = await loadWorkspace();
  if (!workspace.cafe) redirect(workspace.links.length ? "/my" : "/onboarding");
  const first = await firstQueue(workspace.cafe.id, workspace.outlets.find((outlet) => outlet.active)?.id);
  return <OrdersPanel workspace={workspace} first={first} />;
}

export default function OrdersPage() {
  return (
    <Page>
      <Suspense fallback={<VStack gap={8}><PageHeader title="Orders" /><Spinner label="Loading orders" /></VStack>}><OrdersContent /></Suspense>
    </Page>
  );
}
