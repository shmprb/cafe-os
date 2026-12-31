import { Suspense } from "react";
import { Spinner } from "@astryxdesign/core/Spinner";
import { CredentialForm } from "@/components/auth/credential-form";
import { customerAddress, customerSite, loginDestination, teamAddress } from "@/lib/site";

export const metadata = { title: "Sign in" };

async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const customer = customerSite();
  const otherSite = customer ? teamAddress() : customerAddress();
  return <CredentialForm mode={customer ? "customer" : "login"} destination={loginDestination(next, customer)} otherLogin={otherSite + "/auth/login"} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <Suspense fallback={<Spinner label="Opening sign-in…" />}><SignIn searchParams={searchParams} /></Suspense>;
}
