import { Suspense } from "react";
import { redirect, unstable_rethrow } from "next/navigation";
import { Spinner } from "@astryxdesign/core/Spinner";
import type { Member } from "@/features/marketing/club";
import type { Sale } from "@/lib/api";
import { loadWorkspace } from "@/lib/workspace";
import { createClient } from "@/lib/supabase/server";
import { visitor, whoIs } from "@/lib/supabase/who";
import { JoinCafe } from "./join-cafe";
import { PageHeader } from "@/components/layout/page";
import { Notice } from "@/components/loyalty/ui";
import { authDestination } from "@/components/auth/destinations";
import { RestaurantPicker } from "./frame";
import { pathTo, restaurantFor, type PortalView } from "./pages";
import { Portal, type PortalData } from "./portal";

type Query = Record<"c" | "invite" | "focus", string | string[] | undefined>;
export type PortalQuery = Promise<Partial<Query>>;
const one = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value);

/** What each page shows first, read here so it is in the page itself. A read that fails is left to the browser, which tries again. */
async function firstReads(client: Awaited<ReturnType<typeof createClient>>, view: PortalView, c?: string) {
  if (!c || view === "link") return {};
  const read = async <T,>(op: string, params: object) => {
    const { data, error } = await client.rpc(op, params).abortSignal(AbortSignal.timeout(8000));
    return error || data === null ? undefined : (data as T);
  };
  const [points, club, history] = await Promise.all([
    read<PortalData>("cafe_portal", { c }),
    view === "home" || view === "account" ? read<Member>("cafe_club", { c, action: "read", payload: {} }) : undefined,
    view === "history" ? read<Sale[]>("cafe_my_history", { c, page_no: 0 }) : undefined,
  ]);
  return { points, club, history };
}

async function PortalContent({ view, query }: { view: PortalView; query: PortalQuery }) {
  const client = await createClient();
  const search = await query;
  const source = { c: one(search.c), invite: one(search.invite), focus: one(search.focus) };
  const params = new URLSearchParams();
  if (source.c) params.set("c", source.c);
  if (source.focus) params.set("focus", source.focus);
  if (source.invite) params.set("invite", source.invite);
  const destination = authDestination(pathTo(view) + "?" + params, pathTo(view));
  if (!(await visitor(client))) redirect(`/auth/login?next=${encodeURIComponent(destination)}`);
  const workspace = await loadWorkspace();
  const cafe = restaurantFor(workspace.links, source.c);
  const linking = view === "home" && source.c && (source.focus || source.invite) && cafe?.id !== source.c;
  if (linking && source.c) {
    const { data } = await client.rpc("cafe_scan_menu", { c: source.c });
    if (!data) return <Notice>Scan the current café QR to join.</Notice>;
    return <>
      <PageHeader title={data.name} />
      <JoinCafe cafe={source.c} name={data.name} email={workspace.email} returnTo={destination} />
    </>;
  }
  const shown = view;
  return <Portal key={`${shown}:${cafe?.id ?? "unlinked"}`} cafe={cafe} workspace={workspace} view={shown} source={source} first={await firstReads(client, shown, cafe?.id)} />;
}

export function PortalScreen(props: { view: PortalView; query: PortalQuery }) {
  return <Suspense fallback={<Spinner label="Loading your points" />}><PortalContent {...props} /></Suspense>;
}

/** The choice of restaurant in the frame. It is an extra, so if it cannot load the page goes on without it. The page itself sends anyone signed out to sign in. */
export async function Restaurants() {
  const client = await createClient();
  const who = await whoIs(client);
  if (!who || who === "unreachable") return null;
  const workspace = await loadWorkspace().catch((failure) => { unstable_rethrow(failure); });
  return workspace ? <RestaurantPicker links={workspace.links} /> : null;
}
