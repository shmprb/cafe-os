import { Suspense } from "react";
import { Page } from "@/components/layout/page";
import { loadOwner } from "@/features/owner/access";
import { FailedPage, LoadingPage } from "@/features/owner/states";
import { createClient } from "@/lib/supabase/server";
import type { MenuItem } from "@/lib/api";
import { RewardPanel } from "@/features/rewards/reward-panel";

export const metadata = { title: "Rewards" };

async function Rewards() {
  const { cafe, rewards } = await loadOwner();
  const db = await createClient();
  const [menu, photo] = await Promise.all([
    db.rpc("cafe_menu", { c: cafe.id }),
    db.rpc("cafe_menu_photo", { c: cafe.id }),
  ]);
  if (menu.error || photo.error) return <FailedPage title="Rewards">The menu did not load. Refresh to try again.</FailedPage>;
  return <RewardPanel menu={menu.data as MenuItem[]} photo={photo.data as string | null} cafe={cafe.id} rewards={rewards} rate={cafe.rate} />;
}

export default function RewardsPage() {
  return <Page><Suspense fallback={<LoadingPage title="Rewards" label="Loading rewards" />}><Rewards /></Suspense></Page>;
}
