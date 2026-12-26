import { Suspense } from "react";
import { redirect } from "next/navigation";
import { loadWorkspace } from "@/lib/workspace";
import { OrdersPanel } from "@/features/orders/orders-panel";

export const metadata = { title: "Orders" };

async function OrdersContent() {
  const workspace = await loadWorkspace();
  if (!workspace.cafe) redirect(workspace.links.length ? "/my" : "/onboarding");
  return <OrdersPanel workspace={workspace} />;
}

export default function Page() {
  return (
    <>
      <header className="page-head"><div><h1 className="page-title">Orders</h1><p className="page-subtitle">Take orders for customers, watch table QR orders arrive and update the kitchen queue.</p></div></header>
      <Suspense fallback={<p className="loading" role="status">Loading orders…</p>}><OrdersContent /></Suspense>
    </>
  );
}
