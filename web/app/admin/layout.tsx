import { Suspense } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { visitor } from "@/lib/supabase/who";
import { Spinner } from "@astryxdesign/core/Spinner";
import { authDestination } from "@/components/auth/destinations";
import { onPhone } from "@/components/layout/phone";
import { FounderBlocked, FounderShell } from "@/features/admin/shell";

export const metadata = { title: { default: "Founder console", template: "%s · Maître" }, robots: { index: false, follow: false } };

async function Gate({ children }: { children: React.ReactNode }) {
  const [db, requestHeaders] = await Promise.all([createClient(), headers()]);
  const next = authDestination(requestHeaders.get("x-cafe-path"), "/admin");
  if (!(await visitor(db))) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  const { data, error } = await db.rpc("cafe_admin_access");
  if (error?.message === "MFA_REQUIRED") redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  if (error || !data) return <FounderBlocked denied={!error || error.code === "42501"} />;
  return <FounderShell email={data.email} phone={await onPhone()}>{children}</FounderShell>;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<FounderShell><Spinner label="Checking access" /></FounderShell>}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}
