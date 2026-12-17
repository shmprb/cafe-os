import { Suspense } from "react";
import { loadWorkspace } from "@/lib/workspace";
import { Checkout } from "@/features/checkout/checkout";

async function CheckoutContent() {
  const workspace = await loadWorkspace();
  return <Checkout workspace={workspace} key={workspace.cafe?.id} />;
}

export default function CheckoutPage() {
  return <Suspense fallback={<p role="status">Loading checkout…</p>}><CheckoutContent /></Suspense>;
}
