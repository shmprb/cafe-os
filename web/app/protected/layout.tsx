import { Suspense } from "react";
import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { loadWorkspace } from "@/lib/workspace";

async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { cafe, email, links, aal } = await loadWorkspace();
  if (!cafe) redirect(links.length ? "/my" : "/onboarding");
  if (cafe.role === "owner" && aal !== "aal2") redirect("/auth/mfa");
  if (!cafe.ready) redirect("/onboarding");
  return <WorkspaceShell name={cafe.name} role={cafe.role} email={email}>{children}</WorkspaceShell>;
}

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<p className="loading" role="status">Loading workspace…</p>}><WorkspaceLayout>{children}</WorkspaceLayout></Suspense>;
}
