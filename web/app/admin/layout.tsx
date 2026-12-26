import { Suspense } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";

import { ShieldCheck } from "lucide-react";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { authDestination } from "@/components/auth/destinations";
import { SignOut } from "@/components/layout/sign-out";
import { AdminNavigation } from "@/features/admin/navigation";
import "./admin.css";

export const metadata = { title: "Super Admin", robots: { index: false, follow: false } };

async function Gate({ children }: { children: React.ReactNode }) {
  const [db, requestHeaders] = await Promise.all([createClient(), headers()]);
  const next = authDestination(requestHeaders.get("x-cafe-path"), "/admin");
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  const { data, error } = await db.rpc("cafe_admin_access");
  if (error?.message === "MFA_REQUIRED") redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  if (error || !data)
    return (
      <main className="admin-denied">
        <ShieldCheck size={38} aria-hidden="true" />
        <h1>Admin access required</h1>
        <p>Only authorized founder accounts with two-step verification can open this workspace.</p>
        <div>

          <SignOut />
        </div>
      </main>
    );
  return (
    <div className="admin-shell">
      <AdminNavigation />
      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-heading">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>
              {process.env.NEXT_PUBLIC_SUPABASE_URL?.startsWith("http://127.0.0.1:")
                ? "Local demo · Fictional records"
                : "Private founder workspace"}
            </span>
          </div>
          <div className="admin-session">
            <span>{data.email}</span>
            <SignOut className="admin-signout" />
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <p className="loading" role="status">
          Checking admin access.
        </p>
      }
    >
      <Gate>{children}</Gate>
    </Suspense>
  );
}
