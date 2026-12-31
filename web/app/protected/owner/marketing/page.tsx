import { Suspense } from "react";
import { customerAddress } from "@/lib/site";
import { Page } from "@/components/layout/page";
import { loadOwner } from "@/features/owner/access";
import { LoadingPage } from "@/features/owner/states";
import { Marketing } from "@/features/marketing/marketing";
export const metadata = { title: "Marketing" };
async function Content() {
  const { cafe } = await loadOwner();
  return <Marketing cafe={cafe.id} name={cafe.name} customerOrigin={customerAddress()} />;
}
export default function MarketingPage() {
  return <Page><Suspense fallback={<LoadingPage title="Marketing" label="Loading marketing" />}><Content /></Suspense></Page>;
}
