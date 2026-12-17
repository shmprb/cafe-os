import { Suspense } from "react";
import { CredentialForm } from "@/components/auth/credential-form";
import { authDestination } from "@/components/auth/destinations";

export const metadata = { title: "Sign in" };

async function SignIn({ searchParams }: { searchParams: Promise<{ area?: string; next?: string }> }) {
  const { area, next } = await searchParams;
  const customer = area === "customer";
  return <CredentialForm key={customer ? "customer" : "team"} mode={customer ? "customer" : "login"} destination={authDestination(next, customer ? "/my" : "/protected")} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ area?: string; next?: string }> }) {
  return <Suspense fallback={<p role="status">Loading sign in…</p>}><SignIn searchParams={searchParams} /></Suspense>;
}
