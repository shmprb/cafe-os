import { Suspense } from "react";
import { Spinner } from "@astryxdesign/core/Spinner";
import { CredentialForm } from "@/components/auth/credential-form";

export const metadata = { title: "Create your account" };

async function Join({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  return <CredentialForm mode="signup" destination="/onboarding" initialKind={kind} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  return <Suspense fallback={<Spinner label="Opening sign-up…" />}><Join searchParams={searchParams} /></Suspense>;
}
