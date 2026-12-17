import { Suspense } from "react";
import { loadOwner } from "@/features/owner/access";
import { OutletPanel } from "@/features/owner/outlet-panel";

export const metadata = { title: "Outlets" };

async function Outlets() {
  const { cafe, outlets } = await loadOwner();
  return <OutletPanel cafe={cafe.id} outlets={outlets} />;
}

export default function Page() {
  return (
    <>
      <header className="page-head"><div><h1 className="page-title">Outlets</h1><p className="page-subtitle">Manage where your café records loyalty checkouts.</p></div></header>
      <Suspense fallback={<p className="loading" role="status">Loading outlets…</p>}><Outlets /></Suspense>
    </>
  );
}
