import { Suspense } from "react";
import { redirect } from "next/navigation";
import { loadWorkspace } from "@/lib/workspace";
import { CustomerDirectory } from "./directory";
import { Recovery } from "@/features/transactions/recovery";
import { Activity } from "@/features/transactions/activity";

type View = "customers" | "recovery" | "activity";

async function OwnerContent({ view }: { view: View }) {
  const workspace = await loadWorkspace();
  if (workspace.cafe?.role !== "owner") redirect("/protected");
  if (workspace.aal !== "aal2") redirect("/auth/mfa");
  const { id } = workspace.cafe;
  if (view === "recovery") return <Recovery cafe={id} outlets={workspace.outlets} key={id} />;
  if (view === "activity") return <Activity cafe={id} key={id} />;
  return <CustomerDirectory cafe={id} key={id} />;
}

export function OwnerScreen({ view }: { view: View }) {
  return <Suspense fallback={<p role="status">Loading {view}…</p>}><OwnerContent view={view} /></Suspense>;
}
