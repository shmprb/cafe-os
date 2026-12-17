import { Suspense } from "react";
import { redirect } from "next/navigation";
import { loadWorkspace } from "@/lib/workspace";
import { createClient } from "@/lib/supabase/server";
import { Portal, type PortalView } from "./portal";

export type PortalQuery = Promise<{ c?: string }>;

async function PortalContent({ view, query }: { view: PortalView; query: PortalQuery }) {
  const client = await createClient();
  const { data } = await client.auth.getClaims();
  const next = view === "home" ? "/my" : `/my/${view}`;
  if (!data?.claims?.sub) redirect(`/auth/login?area=customer&next=${encodeURIComponent(next)}`);
  const [workspace, search] = await Promise.all([loadWorkspace(), query]);
  const cafe = workspace.links.find((link) => link.id === search.c) ?? workspace.links[0];
  return <Portal key={`${view}:${cafe?.id ?? "unlinked"}`} cafe={cafe} workspace={workspace} view={view} />;
}

export function PortalScreen(props: { view: PortalView; query: PortalQuery }) {
  return <Suspense fallback={<p className="loyal-portal-frame loyal-portal-body" role="status">Loading your loyalty account…</p>}><PortalContent {...props} /></Suspense>;
}
