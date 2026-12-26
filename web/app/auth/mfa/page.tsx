import { Suspense } from "react";
import { Spinner } from "@astryxdesign/core/Spinner";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { authDestination } from "@/components/auth/destinations";
import { MfaForm } from "@/components/auth/mfa-form";

export const metadata = { title: "Two-step verification" };

async function Mfa({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ next }, supabase] = await Promise.all([searchParams, createClient()]);
  const destination = authDestination(next, "/protected");
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");
  if (claims.claims.aal === "aal2") redirect(destination);

  const { data, error } = await supabase.auth.mfa.listFactors();
  return <MfaForm factor={data?.totp.find((factor) => factor.status === "verified")?.id} stale={data?.all.filter((factor) => factor.factor_type === "totp" && factor.status === "unverified").map((factor) => factor.id) ?? []} destination={destination} unavailable={Boolean(error)} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <Suspense fallback={<Spinner label="Opening two-step verification…" />}><Mfa searchParams={searchParams} /></Suspense>;
}
