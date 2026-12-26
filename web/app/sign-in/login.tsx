"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, LockKeyhole, ShieldCheck } from "lucide-react";
import { PasswordField } from "@/components/auth/inputs";
import { useHydrated } from "@/components/auth/use-hydrated";
import { createClient } from "@/lib/supabase/client";

export function FounderLogin({ destination }: { destination: string }) {
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || busy) return;
    setBusy(true);
    setMessage("");
    const fields = new FormData(event.currentTarget);
    try {
      const { error } = await createClient().auth.signInWithPassword({
        email: String(fields.get("email")).trim(),
        password: String(fields.get("password")),
      });
      if (!error) {
        window.location.replace("/sign-in?next=" + encodeURIComponent(destination));
        return;
      }
      setMessage(error.status === 429 ? "Too many attempts. Wait a few minutes and try again." : "Sign-in failed. Check your email and password.");
    } catch {
      setMessage("Could not reach the sign-in service. Please try again.");
    }
    setBusy(false);
  }

  return <>
    <div className="founder-label"><LockKeyhole size={15} aria-hidden="true"/> Private workspace</div>
    <h1>Founder sign in</h1>
    <p>Use your approved Motherboard account.</p>
    <form method="post" onSubmit={submit}>
      <label className="field">Email address
        <input className="control" name="email" type="email" placeholder="you@company.com" autoComplete="username" required maxLength={254} />
      </label>
      <PasswordField placeholder="Enter your password" />
      {message && <p className="notice notice-error" role="alert">{message}</p>}
      <button className="button" disabled={!hydrated || busy}>
        {busy ? "Signing in…" : "Sign in"}<ArrowRight size={19} aria-hidden="true"/>
      </button>
    </form>
    <div className="founder-note"><ShieldCheck size={19} aria-hidden="true"/>Two-step verification is required.</div>
  </>;
}
