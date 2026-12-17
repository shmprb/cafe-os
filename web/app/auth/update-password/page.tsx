import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { UpdatePassword } from "@/components/auth/update-password";

export const metadata = { title: "Choose a new password" };

async function Recovery() {
  const { data } = await (await createClient()).auth.getClaims();
  if (!data?.claims) redirect("/auth/forgot-password");
  return <UpdatePassword />;
}

export default function Page() {
  return <Suspense fallback={<p role="status">Loading password reset…</p>}><Recovery /></Suspense>;
}
