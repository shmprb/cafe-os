import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { Page } from "@/components/layout/page";
import { loadOwner } from "@/features/owner/access";
import { FailedPage, LoadingPage } from "@/features/owner/states";
import { TeamPanel, type Team } from "@/features/team/team-panel";

export const metadata = { title: "Team" };

async function TeamSettings() {
  const { cafe, outlets } = await loadOwner();
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_team", { c: cafe.id });
  if (error || !data) return <FailedPage title="Team">The team list did not load. Refresh the page to try again.</FailedPage>;
  return <TeamPanel cafe={cafe.id} outlets={outlets} team={data as Team} />;
}

export default function TeamPage() {
  return <Page width="record"><Suspense fallback={<LoadingPage title="Team" label="Loading team" />}><TeamSettings /></Suspense></Page>;
}
