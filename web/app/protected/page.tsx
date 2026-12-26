import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Center } from "@astryxdesign/core/Center";
import { Spinner } from "@astryxdesign/core/Spinner";
import { loadWorkspace } from "@/lib/workspace";

export const metadata = { title: "Workspace" };

async function WorkspaceHome(): Promise<never> {
  const { cafe, links, aal } = await loadWorkspace();
  if (!cafe) redirect(links.length ? "/my" : "/onboarding");
  if (cafe.role === "owner" && aal !== "aal2") redirect("/auth/mfa");
  if (!cafe.ready) redirect("/onboarding");
  redirect(cafe.role === "owner" ? "/protected/owner" : "/protected/checkout");
}

export default function Page() {
  return <Suspense fallback={<Center height="100dvh"><Spinner label="Loading your workspace" /></Center>}><WorkspaceHome /></Suspense>;
}

