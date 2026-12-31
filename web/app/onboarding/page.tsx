import { Suspense } from "react";
import { Spinner } from "@astryxdesign/core/Spinner";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/frame";
import { SignOut } from "@/components/layout/sign-out";
import { customerAddress } from "@/lib/site";
import { Setup } from "@/features/onboarding/setup";
import { loadWorkspace } from "@/lib/workspace";

export const metadata = { title: "Set up" };

async function Onboarding({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const [workspace, { kind }] = await Promise.all([loadWorkspace(), searchParams]);
  if (workspace.cafe?.ready) redirect("/protected");
  return <Setup customerOrigin={customerAddress()} key={kind ?? "default"} initial={workspace} kind={kind} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  return (
    <AuthFrame actions={<SignOut />}>
      <Suspense fallback={<Spinner label="Opening setup…" />}><Onboarding searchParams={searchParams} /></Suspense>
    </AuthFrame>
  );
}
