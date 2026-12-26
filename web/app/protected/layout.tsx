import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Center } from "@astryxdesign/core/Center";
import { Spinner } from "@astryxdesign/core/Spinner";
import { headers } from "next/headers";
import { onPhone } from "@/components/layout/phone";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { authDestination } from "@/components/auth/destinations";
import { loadWorkspace } from "@/lib/workspace";

async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { cafe, email, links, aal } = await loadWorkspace();
  if (!cafe) redirect(links.length ? "/my" : "/onboarding");
  if (cafe.role === "owner" && aal !== "aal2") {
    const requestHeaders = await headers();
    const next = authDestination(requestHeaders.get("x-cafe-path"), "/protected");
    redirect("/auth/mfa?next=" + encodeURIComponent(next));
  }
  if (!cafe.ready) redirect("/onboarding");
  return <WorkspaceShell name={cafe.name} role={cafe.role} email={email} phone={await onPhone()}>{children}</WorkspaceShell>;
}

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<Center height="100dvh"><Spinner label="Loading your workspace" /></Center>}><WorkspaceLayout>{children}</WorkspaceLayout></Suspense>;
}
