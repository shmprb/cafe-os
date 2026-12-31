import { Suspense } from "react";
import { VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Page, PageHeader } from "@/components/layout/page";
import { loadWorkspace } from "@/lib/workspace";
import { customerAddress } from "@/lib/site";
import { Checkout } from "@/features/checkout/checkout";

export const metadata = { title: "Checkout" };

async function CheckoutContent() {
  const workspace = await loadWorkspace();
  return <Checkout customerOrigin={customerAddress()} workspace={workspace} key={workspace.cafe?.id} />;
}

export default function CheckoutPage() {
  return <Page><Suspense fallback={<VStack gap={8}><PageHeader title="Checkout" /><Spinner label="Loading checkout" /></VStack>}><CheckoutContent /></Suspense></Page>;
}
