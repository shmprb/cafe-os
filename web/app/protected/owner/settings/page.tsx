import Link from "next/link";
import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";
import { loadOwner } from "@/features/owner/access";

export const metadata = { title: "Settings" };

async function Settings() {
  const { cafe, email } = await loadOwner();
  return (
    <div className="form-grid">
      <section className="panel stack"><h2 className="panel-heading">Workspace</h2><dl className="stack"><div><dt className="subtle">Café name</dt><dd className="font-bold">{cafe.name}</dd></div><div><dt className="subtle">Time zone</dt><dd>India Standard Time (Asia/Kolkata)</dd></div></dl></section>
      <section className="panel stack"><h2 className="panel-heading">Owner account</h2><dl><dt className="subtle">Verified email</dt><dd className="break-all font-bold">{email}</dd></dl><span className="pill"><ShieldCheck size={16} aria-hidden="true" />Two-step verification active</span><Link className="button-secondary justify-self-start" href="/auth/forgot-password">Reset password</Link></section>
    </div>
  );
}

export default function Page() {
  return (
    <>
      <header className="page-head"><div><h1 className="page-title">Settings</h1><p className="page-subtitle">Review account security and café workspace details.</p></div></header>
      <Suspense fallback={<p className="loading" role="status">Loading settings…</p>}><Settings /></Suspense>
    </>
  );
}
