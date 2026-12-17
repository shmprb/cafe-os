import { Suspense } from "react";
import { loadOwner } from "@/features/owner/access";
import { RewardPanel } from "@/features/rewards/reward-panel";

export const metadata = { title: "Rewards" };

async function Rewards() {
  const { cafe, rewards } = await loadOwner();
  return <RewardPanel cafe={cafe.id} rewards={rewards} rate={cafe.rate} />;
}

export default function Page() {
  return (
    <>
      <header className="page-head"><div><h1 className="page-title">Rewards</h1><p className="page-subtitle">Set how regulars earn points and what they can claim.</p></div></header>
      <Suspense fallback={<p className="loading" role="status">Loading rewards…</p>}><Rewards /></Suspense>
    </>
  );
}
