import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Spinner } from "@astryxdesign/core/Spinner";
import { createClient } from "@/lib/supabase/server";
import { visitor } from "@/lib/supabase/who";
import { UpdatePassword } from "@/components/auth/update-password";
import { recoveryNeedsMfa } from "@/components/auth/policy";

export const metadata = { title: "Choose a new password" };

async function Recovery() {
  const supabase = await createClient();
  const who = await visitor(supabase);
  if (!who) redirect("/auth/forgot-password");

  const [factors, workspace] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.rpc("cafe_workspace"),
  ]);
  const verifiedTotp = Boolean(factors.data?.totp?.some((factor) => factor.status === "verified"));
  const role = (workspace.data as { cafe?: { role?: string } | null } | null)?.cafe?.role ?? null;
  const checked = !factors.error && !workspace.error;
  const aal = typeof who.aal === "string" ? who.aal : null;
  if (recoveryNeedsMfa({ aal, role, verifiedTotp, checked })) {
    redirect("/auth/mfa?next=%2Fauth%2Fupdate-password");
  }
  return <UpdatePassword />;
}

export default function Page() {
  return <Suspense fallback={<Spinner label="Opening password reset…" />}><Recovery /></Suspense>;
}
