import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { SignOut } from "@/components/layout/sign-out";
import { Founder } from "@/features/commerce/account";
export const metadata = { title: "Founder CRM", robots: { index: false } };
async function Inbox() {
  const db = await createClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims) redirect("/sign-in?next=%2Ffounder");
  const { data, error } = await db.rpc("cafe_founder_crm");
  if (error?.message === "MFA_REQUIRED") redirect("/sign-in?next=%2Ffounder");
  return (
    <>
      <div className="mx-auto max-w-6xl px-5 pt-5 text-right">
        {!error && data && <Link href="/admin" prefetch={false} className="button-secondary mr-3">Super Admin Console</Link>}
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
