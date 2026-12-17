import "server-only";

import { redirect } from "next/navigation";
import { loadWorkspace } from "@/lib/workspace";

export async function loadOwner() {
  const workspace = await loadWorkspace();
  if (!workspace.cafe) redirect(workspace.links.length ? "/my" : "/onboarding");
  if (workspace.cafe.role !== "owner") redirect("/protected/checkout");
  if (workspace.aal !== "aal2") redirect("/auth/mfa");
  if (!workspace.cafe.ready) redirect("/onboarding");
  return { ...workspace, cafe: workspace.cafe };
}
