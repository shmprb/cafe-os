import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadWorkspace } from "@/lib/workspace";
import type { Look } from "@/features/marketing/shared";
import { customerAddress } from "@/lib/site";
import { CustomerDirectory } from "./directory";
import { Recovery } from "@/features/transactions/recovery";
import { Activity } from "@/features/transactions/activity";
import { LoadingPage } from "@/features/owner/states";

type View = "customers" | "recovery" | "activity";
const titles = { customers: "Customers", recovery: "Recovery", activity: "Activity" };

async function OwnerContent({ view }: { view: View }) {
  const workspace = await loadWorkspace();
  if (workspace.cafe?.role !== "owner") redirect("/protected");
  if (workspace.aal !== "aal2") redirect("/auth/mfa");
  const { id } = workspace.cafe;
  if (view === "recovery") return <Recovery cafe={id} outlets={workspace.outlets} key={id} />;
  if (view === "activity") return <Activity cafe={id} key={id} />;
  // The card looks the way the owner set it up in Marketing. Without that answer it stays plain.
  const { data } = await (await createClient()).rpc("cafe_marketing", { c: id });
  return <CustomerDirectory customerOrigin={customerAddress()} cafe={id} brand={(data as { brand?: Look } | null)?.brand} name={workspace.cafe.name} rewards={workspace.rewards} key={id} />;
}

export function OwnerScreen({ view }: { view: View }) {
  return <Suspense fallback={<LoadingPage title={titles[view]} label={`Loading ${view}`} />}><OwnerContent view={view} /></Suspense>;
}
