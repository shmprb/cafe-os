import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Spinner } from "@astryxdesign/core/Spinner";
import { loadWorkspace } from "@/lib/workspace";
import { createClient } from "@/lib/supabase/server";
import { PortalFrame } from "./frame";
import { Portal, type PortalView } from "./portal";

export type PortalQuery = Promise<{ c?: string; invite?:string; focus?:string }>;

async function PortalContent({ view, query }: { view: PortalView; query: PortalQuery }) {
  const client = await createClient();
  const { data } = await client.auth.getClaims();
  const next = view === "home" ? "/my" : `/my/${view}`;
  if (!data?.claims?.sub) redirect(`/auth/login?area=customer&next=${encodeURIComponent(next)}`);
  const [workspace, search] = await Promise.all([loadWorkspace(), query]);
  const match = workspace.links.find((link) => link.id === search.c);
  const linking = view==="home" && search.c && (search.focus || search.invite) && !match;
  const cafe = match ?? workspace.links[0];
  return <Portal key={`${view}:${cafe?.id ?? "unlinked"}`} cafe={cafe} workspace={workspace} view={linking?"link":view} source={search} />;
}

export function PortalScreen(props: { view: PortalView; query: PortalQuery }) {
  return <Suspense fallback={<PortalFrame><Spinner label="Loading your points" /></PortalFrame>}><PortalContent {...props} /></Suspense>;
}
