import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Brand } from "@/components/layout/brand";
import { SignOut } from "@/components/layout/sign-out";
import { Setup } from "@/features/onboarding/setup";
import { loadWorkspace } from "@/lib/workspace";
import "./setup.css";

export const metadata = { title: "Get started" };

async function Onboarding({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const [workspace, { kind }] = await Promise.all([loadWorkspace(), searchParams]);
  if (workspace.cafe?.ready) redirect("/protected");
  return <Setup key={kind ?? "default"} initial={workspace} kind={kind} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  return (
    <>
      <header className="setup-top"><Link href="/"><Brand /></Link><SignOut /></header>
      <main className="setup-main"><Suspense fallback={<p className="loading" role="status">Loading setup…</p>}><Onboarding searchParams={searchParams} /></Suspense></main>
    </>
  );
}
