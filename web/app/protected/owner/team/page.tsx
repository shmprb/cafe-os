import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { loadOwner } from "@/features/owner/access";
import { TeamPanel, type Team } from "@/features/team/team-panel";

export const metadata = { title: "Team" };

async function TeamSettings() {
  const { cafe, outlets } = await loadOwner();
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_team", { c: cafe.id });
  if (error || !data) return <p className="notice notice-error" role="alert">Could not load staff access. Refresh to try again.</p>;
  return <TeamPanel cafe={cafe.id} outlets={outlets} team={data as Team} />;
}

export default function Page() {
  return (
    <>
      <header className="page-head"><div><h1 className="page-title">Team</h1><p className="page-subtitle">Manage who can work at each counter.</p></div></header>
      <Suspense fallback={<p className="loading" role="status">Loading team…</p>}><TeamSettings /></Suspense>
    </>
  );
}
