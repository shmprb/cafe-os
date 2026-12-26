import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { Page } from "@/components/layout/page";
import { loadOwner } from "@/features/owner/access";
import { FailedPage, LoadingPage } from "@/features/owner/states";
import { Subscription } from "@/features/commerce/account";

export const metadata = { title: "Subscription" };

async function Account() {
  const { cafe } = await loadOwner();
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_owner_subscription", { c: cafe.id });
  if (error || !data) return <FailedPage title="Subscription">The subscription did not load. Refresh the page to try again.</FailedPage>;
  return <Subscription initial={data} />;
}

export default function SubscriptionPage() {
  return <Page width="record"><Suspense fallback={<LoadingPage title="Subscription" label="Loading subscription" />}><Account /></Suspense></Page>;
}
