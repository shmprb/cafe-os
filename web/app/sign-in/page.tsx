import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { createFounderClient } from "@/lib/supabase/founder";
import { founderDestination } from "@/lib/site";
import { SignOut } from "@/components/layout/sign-out";
import { MfaForm } from "@/components/auth/mfa-form";
import { FounderLogin } from "./login";
import { CoffeeHouse } from "./coffee-house";
import "../auth/auth.css";
import "./sign-in.css";

export const metadata = {
  title: "Founder sign in",
  description: "Private access to the Motherboard founder workspace.",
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
    return <div className="stack">
      <h1>Founder access required</h1>
      <p>This account could not be verified as an approved founder. Sign out to try another account.</p>
      <SignOut />
    </div>;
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
  return <main className="founder-entry">
    <div className="founder-art">
      <div className="founder-wordmark"><ShieldCheck aria-hidden="true" size={32} /> Motherboard</div>
      <CoffeeHouse />
    </div>
    <section className="founder-entry-main" aria-label="Founder access">
      <div className="founder-entry-content">
        <Suspense fallback={<p role="status">Checking founder access…</p>}><Access {...props} /></Suspense>
      </div>
      <footer><span aria-hidden="true" />Local preview · Fictional records</footer>
    </section>
  </main>;
}
