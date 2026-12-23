"use client";

import Link from "next/link";
import { ArrowRight, AtSign, KeyRound, Store } from "lucide-react";
import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { CodeField, PasswordField } from "./inputs";
import { useHydrated } from "./use-hydrated";
import { authFailureMessage, type AuthErrorContext } from "./policy";

type Mode = "login" | "customer" | "signup" | "recovery";

export function CredentialForm({ mode, destination, initialKind }: { mode: Mode; destination: string; initialKind?: string }) {
  const hydrated = useHydrated();
  const [phase, setPhase] = useState<"initial" | "code">("initial");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState(initialKind === "staff" ? "staff" : "owner");
  const title = phase === "code" ? "Check your email" : {
    login: "Welcome back",
    customer: "Your café rewards",
    signup: "Join Café OS",
    recovery: "Reset your password",
  }[mode];
  const description = phase === "code" ? "Enter the six-digit code we sent to " + email + "." : {
    login: "Sign in to your café workspace.",
    customer: "Sign in with an email code to see your points and rewards.",
    signup: "Use the email address your invitation was issued to.",
    recovery: "Enter your account email. We'll send a code to verify the reset before you choose a new password. Owners also verify with their authenticator.",
  }[mode];
  const codeGuidance = mode === "recovery"
    ? "Codes expire and can be used once. If the code is invalid or has expired, request a fresh one. Lost your authenticator? Ask the café owner or operator to verify your identity and arrange a replacement. Never share codes or setup keys."
    : mode === "signup"
      ? "Codes and invitations expire. If your invitation has expired, ask the café owner or operator who issued it for a replacement invitation."
      : "Codes expire and can only be used once. If the code is invalid or has expired, check the email address and request a fresh code.";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || pending) return;
    const form = new FormData(event.currentTarget);
    const auth = createClient().auth;
    const password = String(form.get("password") ?? "");
    const address = String(form.get("email") ?? email).trim().toLowerCase();
    const joinPath = "/onboarding?kind=" + kind;
    setPending(true);
    setError("");
    try {
      if (phase === "code") {
        const token = String(form.get("code") ?? "").trim();
        const { error } = await auth.verifyOtp({
          email: address, token, type: mode === "recovery" ? "recovery" : "email",
        });
        if (error) throw error;
        if (mode === "recovery") {
          window.location.replace("/auth/update-password");
          return;
        }
        window.location.replace(mode === "signup" ? joinPath : destination);
        return;
      }

      if (mode === "login") {
        const { error } = await auth.signInWithPassword({ email: address, password });
        if (error) throw error;
        window.location.replace(destination);
        return;
      }

      if (mode === "signup") {
        const code = String(form.get("invite") ?? "").trim().toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(code)) throw new Error("Paste the 64-character invitation code.");
        const { data, error } = await auth.signUp({ email: address, password });
        if (error) throw error;
        sessionStorage.setItem("cafe-os:invite", JSON.stringify({ code, email: address, kind }));
        if (data.session) {
          window.location.replace(joinPath);
          return;
        }
      } else if (mode === "customer") {
        const { error } = await auth.signInWithOtp({ email: address });
        if (error) throw error;
      } else {
        const { error } = await auth.resetPasswordForEmail(address);
        if (error) throw error;
      }

      setEmail(address);
      setPhase("code");
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Something went wrong. Please try again.";
      if (phase === "code") {
        const context: AuthErrorContext = mode === "recovery" ? "recovery" : mode === "signup" ? "invite" : "code";
        setError(authFailureMessage(raw, context));
      } else {
        setError(raw);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="stack">
      {(mode === "login" || mode === "customer") && (
        <nav className="auth-tabs" aria-label="Sign-in options">
          <Link href="/auth/login" aria-current={mode === "login" ? "page" : undefined}>Café team</Link>
          <Link href="/auth/login?area=customer" aria-current={mode === "customer" ? "page" : undefined}>Customer</Link>
        </nav>
      )}
      <header className="auth-heading">
        <span className="auth-icon">
          {phase === "code" || mode === "customer" ? <AtSign size={23} /> : mode === "recovery" ? <KeyRound size={23} /> : <Store size={23} />}
        </span>
        <h1>{title}</h1>
        <p>{description}</p>
      </header>
      <form className="auth-form" method="post" onSubmit={submit}>
        {phase === "initial" && (
          <>
            {mode === "signup" && (
              <label className="field">
                Invitation type
                <select className="control" value={kind} onChange={(event) => setKind(event.target.value)}>
                  <option value="owner">Café owner</option>
                  <option value="staff">Café staff</option>
                </select>
              </label>
            )}
            <label className="field">
              Email address
              <input className="control" name="email" type="email" autoComplete="email" placeholder="you@example.com" maxLength={254} defaultValue={email} required />
            </label>
            {mode === "signup" && (
              <label className="field">
                Invitation code
                <input className="control" name="invite" autoComplete="off" autoCapitalize="none" spellCheck={false} required />
              </label>
            )}
            {(mode === "signup" || mode === "login") && <PasswordField newPassword={mode === "signup"} />}
            {mode === "login" && <Link className="text-link justify-self-end text-sm" href="/auth/forgot-password">Forgot password?</Link>}
          </>
        )}
        {phase === "code" && <CodeField />}
        {phase === "code" && <p className="subtle">{codeGuidance}</p>}
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <button className="button" disabled={!hydrated || pending}>
          {pending ? "Please wait." : phase === "code" ? "Verify email code" : mode === "login" ? "Sign in" : mode === "signup" ? "Create account" : "Email me a code"}
          <ArrowRight size={17} aria-hidden="true" />
        </button>
        {phase === "code" && (
          <button type="button" className="button-secondary" disabled={pending} onClick={() => { setError(""); setPhase("initial"); }}>
            Change email or request a new code
          </button>
        )}
      </form>
      {mode === "login" && (
        <p className="auth-alt">Have an invitation? <Link className="text-link" href="/auth/sign-up">Create your account</Link></p>
      )}
      {(mode === "signup" || mode === "recovery") && (
        <p className="auth-alt"><Link className="text-link" href="/auth/login">Back to sign in</Link></p>
      )}
    </div>
  );
}
