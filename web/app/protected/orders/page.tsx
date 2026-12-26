import { Suspense } from "react";
import { redirect } from "next/navigation";
import { VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { PageHeader } from "@/components/layout/page";
import { loadWorkspace } from "@/lib/workspace";
import { OrdersPanel } from "@/features/orders/orders-panel";

export const metadata = { title: "Orders" };

async function OrdersContent() {
  const workspace = await loadWorkspace();
  if (!workspace.cafe) redirect(workspace.links.length ? "/my" : "/onboarding");
  return <OrdersPanel workspace={workspace} />;
}

export default function Page() {
  return <Suspense fallback={<VStack gap={8}><PageHeader title="Orders" /><Spinner label="Loading orders" /></VStack>}><OrdersContent /></Suspense>;
}
