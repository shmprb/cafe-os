import { Suspense } from "react";
import { CredentialForm } from "@/components/auth/credential-form";

export const metadata = { title: "Join Café OS", };

async function Join({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  return <CredentialForm mode="signup" destination="/onboarding" initialKind={kind} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  return <Suspense fallback={<p role="status">Loading account setup…</p>}><Join searchParams={searchParams} /></Suspense>;
}
