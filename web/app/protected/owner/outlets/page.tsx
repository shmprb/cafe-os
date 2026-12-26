import { Suspense } from "react";
import { loadOwner } from "@/features/owner/access";
import { LoadingPage } from "@/features/owner/states";
import { OutletPanel } from "@/features/owner/outlet-panel";

export const metadata = { title: "Outlets" };

async function Outlets() {
  const { cafe, outlets } = await loadOwner();
  return <OutletPanel cafe={cafe.id} outlets={outlets} />;
}

export default function Page() {
  return <Suspense fallback={<LoadingPage title="Outlets" label="Loading outlets" />}><Outlets /></Suspense>;
}
