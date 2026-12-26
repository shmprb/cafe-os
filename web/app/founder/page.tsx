import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SignOut } from "@/components/layout/sign-out";
import { Founder } from "@/features/commerce/account";
export const metadata = { title: "Founder CRM", robots: { index: false } };
async function Inbox() {
  const db = await createClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login?next=%2Ffounder");
  const { data, error } = await db.rpc("cafe_founder_crm");
  if (error?.message === "MFA_REQUIRED") redirect("/auth/mfa?next=%2Ffounder");
  return (
    <>
      <div className="mx-auto max-w-6xl px-5 pt-5 text-right">
        <SignOut />
      </div>
      {error || !data ? (
        <main className="panel mx-auto max-w-xl">
          <h1 className="panel-heading">Founder access required</h1>
          <p>Only approved accounts can open this inbox.</p>
        </main>
      ) : (
        <Founder initial={data} />
      )}
    </>
  );
}
export default function Page() {
  return (
    <Suspense fallback={<p className="loading">Checking access…</p>}>
      <Inbox />
    </Suspense>
  );
}
