import { Suspense } from "react";
import { Page } from "@/components/layout/page";
import { loadOwner } from "@/features/owner/access";
import { LoadingPage } from "@/features/owner/states";
import { RewardPanel } from "@/features/rewards/reward-panel";

export const metadata = { title: "Rewards" };

async function Rewards() {
  const { cafe, rewards } = await loadOwner();
  return <RewardPanel cafe={cafe.id} rewards={rewards} rate={cafe.rate} />;
}

export default function RewardsPage() {
  return <Page><Suspense fallback={<LoadingPage title="Rewards" label="Loading rewards" />}><Rewards /></Suspense></Page>;
}
