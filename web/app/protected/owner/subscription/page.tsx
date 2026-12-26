import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { loadOwner } from "@/features/owner/access";
import { Subscription } from "@/features/commerce/account";
export const metadata = { title: "Subscription" };
async function Account() {
  const { cafe } = await loadOwner();
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_owner_subscription", {
    c: cafe.id,
  });
  if (error || !data)
    return (
      <p role="alert">
        Unable to load subscription details. Refresh to try again.
      </p>
    );
  return <Subscription initial={data} />;
}
export default function Page() {
  return (
    <Suspense fallback={<p className="loading">Loading subscription…</p>}>
      <Account />
    </Suspense>
  );
}
