import { Suspense } from "react";
import { Spinner } from "@astryxdesign/core/Spinner";
import { redirect } from "next/navigation";
import { createFounderClient } from "@/lib/supabase/founder";
import { founderDestination } from "@/lib/site";
import { SignOut } from "@/components/layout/sign-out";
import { AuthCard, AuthFrame } from "@/components/auth/frame";
import { MfaForm } from "@/components/auth/mfa-form";
import { FounderLogin } from "./login";

export const metadata = {
  title: "Founder sign in",
  description: "Private access to the Maître founder workspace.",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ next?: string | string[] }> };

async function Access({ searchParams }: Props) {
  const db = await createFounderClient();
  const destination = founderDestination((await searchParams).next);
  const { data } = await db.auth.getClaims();
  if (!data?.claims) return <FounderLogin destination={destination} />;

  // The database checks founder approval before asking for a second factor.
  const access = await db.rpc("cafe_admin_access");
  if (access.data && !access.error) redirect(destination);
  if (access.error?.message !== "MFA_REQUIRED") {
    return (
      <AuthCard title="Founder access not confirmed" description="We could not confirm that this account is an approved founder. Sign out, then sign in with an approved account.">
        <div><SignOut /></div>
      </AuthCard>
    );
  }
  const factors = await db.auth.mfa.listFactors();
  return <MfaForm
    factor={factors.data?.totp.find(f => f.status === "verified")?.id}
    stale={factors.data?.all.filter(f => f.factor_type === "totp" && f.status === "unverified").map(f => f.id) ?? []}
    destination={destination}
    unavailable={Boolean(factors.error)}
  />;
}

export default function SignIn(props: Props) {
  return <AuthFrame founder>
    <Suspense fallback={<Spinner label="Checking founder access…" />}><Access {...props} /></Suspense>
  </AuthFrame>;
}
