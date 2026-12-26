"use client";

import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { SignOut } from "@/components/layout/sign-out";
import { CodeField } from "./inputs";
import { useHydrated } from "./use-hydrated";
import { authFailureMessage } from "./policy";

type Enrollment = { id: string; qr_code: string; secret: string };

export function MfaForm({ factor, stale, destination, unavailable }: { factor?: string; stale: string[]; destination: string; unavailable: boolean }) {
  const hydrated = useHydrated();
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const factorId = factor ?? enrollment?.id;
  const founder = destination === "/founder" || destination.startsWith("/admin");
  const recovering = destination === "/auth/update-password";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || busy) return;
    const code = String(new FormData(event.currentTarget).get("code") ?? "");
    setBusy(true);
    setError("");
    const { mfa } = createClient().auth;

    try {
      if (factorId) {
        const { error } = await mfa.challengeAndVerify({ factorId, code });
        if (error) throw error;
        window.location.replace(destination);
        return;
      }

      for (const factorId of stale) {
        const { error } = await mfa.unenroll({ factorId });
        if (error) throw error;
      }
      const { data, error } = await mfa.enroll({ factorType: "totp", issuer: "Motherboard" });
      if (error) throw error;
      const qrMarkup = data.totp.qr_code.slice(data.totp.qr_code.indexOf(",") + 1).trim();
      const qr_code = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qrMarkup);
      setEnrollment({ id: data.id, secret: data.totp.secret, qr_code });
    } catch (err) {
      setError(authFailureMessage(err instanceof Error ? err.message : "Verification failed. Please try again.", "mfa"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <header className="auth-heading">
        <span className="auth-icon"><ShieldCheck size={23} aria-hidden="true" /></span>
        <h1>{factor ? "Verify your sign-in" : "Secure your workspace"}</h1>
        <p>{factor ? (recovering ? "Enter the current code from your authenticator app to continue resetting your password." : "Enter the current code from your authenticator app.") : founder ? "Connect an authenticator app to protect your founder account." : "Owner accounts use an authenticator app for two-step verification."}</p>
      </header>
      {recovering && factor && <p className="subtle">Your email code was verified. Verify your existing authenticator, then choose a new password.</p>}
      {unavailable ? <p className="notice notice-error" role="alert">Could not check your authenticator. Refresh to try again.</p> : (
        <form className="stack" method="post" onSubmit={submit}>
          {enrollment && (
            <div className="stack">
              <p>Scan this QR code in your authenticator app, then enter the code it shows.</p>
              <Image className="auth-qr" src={enrollment.qr_code.trimEnd()} width={185} height={185} alt="Authenticator setup QR code" unoptimized />
              <details>
                <summary className="text-link">Show manual setup key</summary>
                <code className="auth-secret">{enrollment.secret}</code>
              </details>
            </div>
          )}
          {factorId && <CodeField label="Authenticator code" />}
          {error && <p className="notice notice-error" role="alert">{error}</p>}
          <button className="button" disabled={!hydrated || busy}>{busy ? "Please wait." : factorId ? "Verify code" : "Set up authenticator"}</button>
        </form>
      )}
      <p className="subtle">Codes expire after 30 seconds. If a code is invalid or expired, wait for a fresh one. {founder ? "If you lose access, contact your platform administrator." : "Lost your authenticator device? Ask the café owner or operator to verify your identity and arrange a replacement invitation or authenticator reset."} Never share setup keys or codes.</p>
      <SignOut />
    </div>
  );
}
