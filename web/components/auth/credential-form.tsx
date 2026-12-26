"use client";

import Link from "next/link";
import { ArrowRight, AtSign, KeyRound, Store } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { CodeField, PasswordField } from "./inputs";
import { MobileField, normalizeMobile, type DialCode } from "./mobile";
import { useHydrated } from "./use-hydrated";
import { authFailureMessage, type AuthErrorContext } from "./policy";
import { signUpDestination } from "./destinations";

type Mode = "login" | "customer" | "signup" | "recovery";

function getSignupDetails(form: FormData) {
  const fullName = String(form.get("full_name") ?? "").trim();
  if (!fullName) return { ok: false as const, error: "Enter your full name." };
  if (fullName.length > 120) return { ok: false as const, error: "Your full name is too long." };
  const dial = String(form.get("dial") ?? "+91");
  const phone = normalizeMobile(dial, form.get("mobile"));
  if (!phone.ok) return { ok: false as const, error: phone.error };
  return { ok: true as const, fullName, mobile: phone.mobile };
}

export function CredentialForm({ mode, destination, initialKind }: { mode: Mode; destination: string; initialKind?: string }) {
  const hydrated = useHydrated();
  const [phase, setPhase] = useState<"initial" | "invite" | "code">("initial");
  const [otpLogin, setOtpLogin] = useState(false);
  const [dial, setDial] = useState<DialCode>("+91");
  const inviteInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (phase === "invite") inviteInput.current?.focus();
  }, [phase]);
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState(initialKind === "staff" ? "staff" : "owner");
  const title = phase === "invite" ? "Enter your invitation code" : phase === "code" ? "Check your email" : {
    login: "Welcome back",
    customer: "Your café rewards",
    signup: "Join Motherboard",
    recovery: "Reset your password",
  }[mode];
  const description = phase === "invite"
    ? "Use the 64-character " + (kind === "staff" ? "staff" : "owner") + " invitation for " + email + "."
    : phase === "code" ? "Enter the six-digit code we sent to " + email + "." : {
    login: "Sign in to your café workspace.",
    customer: "Sign in with an email code to see your points and rewards.",
    signup: "Enter your details first. You’ll need your invitation on the next screen.",
    recovery: "Enter your account email. We'll send a code to verify the reset before you choose a new password. Owners also verify with their authenticator.",
  }[mode];
  const codeGuidance = mode === "recovery"
    ? "Codes expire and can be used once. If the code is invalid or has expired, request a fresh one. Lost your authenticator? Ask the café owner or operator to verify your identity and arrange a replacement. Never share codes or setup keys."
    : mode === "signup"
      ? "Codes and invitations expire. If your invitation has expired, ask the café owner or operator who issued it for a replacement invitation."
      : "Codes expire and can only be used once. If the code is invalid or has expired, check the email address and request a fresh code.";
  const wrapperClass = ["stack", mode === "login" ? "auth-login" : "", mode === "signup" ? "auth-signup" : ""]
    .filter(Boolean)
    .join(" ");
  const primaryLabel = pending
    ? "Please wait."
    : phase === "code"
      ? "Verify email code"
      : phase === "invite"
        ? "Create account"
        : mode === "login"
          ? "Login to your Motherboard account"
          : mode === "signup"
            ? "Sign up today for free"
            : "Email me a code";
  const noArrow = phase === "initial" && (mode === "login" || mode === "signup");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || pending) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const address = String(form.get("email") ?? email).trim().toLowerCase();

    if (mode === "signup" && phase === "initial") {
      const details = getSignupDetails(form);
      if (!details.ok) {
        setError(details.error);
        return;
      }
      if (password.length < 10) {
        setError("Use at least 10 characters for your password.");
        return;
      }
      setEmail(address);
      setError("");
      setPhase("invite");
      return;
    }

    const auth = createClient().auth;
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
        if (otpLogin) {
          const { error } = await auth.signInWithOtp({
            email: address,
            options: { shouldCreateUser: false },
          });
          if (error) throw error;
        } else {
          const { error } = await auth.signInWithPassword({ email: address, password });
          if (error) throw error;
          window.location.replace(destination);
          return;
        }
      } else if (mode === "signup") {
        const details = getSignupDetails(form);
        if (!details.ok) {
          setError(details.error);
          return;
        }
        if (password.length < 10) throw new Error("Use at least 10 characters for your password.");
        const code = String(form.get("invite") ?? "").trim().toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(code)) throw new Error("Paste the 64-character invitation code.");
        const { data, error } = await auth.signUp({
          email: address,
          password,
          options: { data: { full_name: details.fullName, mobile: details.mobile } },
        });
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
    <div className={wrapperClass}>
      {mode === "customer" && (
        <nav className="auth-tabs" aria-label="Sign-in options">
          <Link href="/auth/login">Café team</Link>
          <Link href="/auth/login?area=customer" aria-current="page">Customer</Link>
        </nav>
      )}
      {mode === "login" && phase !== "code" ? (
        <header className="auth-welcome">
          <span className="auth-avatar" aria-hidden="true" />
          <h1>Welcome back!<br />Happy to serve you again.</h1>
        </header>
      ) : mode === "signup" && phase === "initial" ? (
        <header className="auth-intro">
          <h1>Get Started - <em>{"It's Free"}</em></h1>
          <p>Take the first step towards growing your business</p>
        </header>
      ) : (
        <header className="auth-heading">
          <span className="auth-icon">
            {phase === "code" || mode === "customer" ? <AtSign size={23} aria-hidden="true" /> : mode === "recovery" ? <KeyRound size={23} aria-hidden="true" /> : <Store size={23} aria-hidden="true" />}
          </span>
          <h1 aria-live="polite">{title}</h1>
          <p className="break-words">{description}</p>
        </header>
      )}
      <form className="auth-form" method="post" onSubmit={submit}>
        {phase !== "code" && (
          <div hidden={phase === "invite"}>
            <div className="stack">
              {mode === "signup" ? (
                <>
                  <label className="field">
                    Full Name
                    <input
                      className="control"
                      name="full_name"
                      type="text"
                      autoComplete="name"
                      placeholder="First & last name"
                      maxLength={120}
                      required
                    />
                  </label>
                  <label className="field">
                    Email
                    <input
                      className="control"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="Enter email"
                      maxLength={254}
                      defaultValue={email}
                      required
                    />
                  </label>
                  <MobileField dial={dial} onDialChange={setDial} />
                  <PasswordField newPassword placeholder="Create a safe password" />
                </>
              ) : (
                <>
                  <label className="field">
                    Email address
                    <input
                      className="control"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder={mode === "login" ? "Enter registered email" : "you@example.com"}
                      maxLength={254}
                      defaultValue={email}
                      required
                    />
                  </label>
                  {mode === "login" && !otpLogin && (
                    <>
                      <PasswordField placeholder="Password" />
                      <div className="auth-actions">
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => {
                            setOtpLogin(true);
                            setError("");
                          }}
                        >
                          Login with OTP instead
                        </button>
                        <Link className="text-link" href="/auth/forgot-password">Forgot password?</Link>
                      </div>
                    </>
                  )}
                  {mode === "login" && otpLogin && (
                    <div className="auth-actions">
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => {
                          setOtpLogin(false);
                          setError("");
                        }}
                      >
                        Login with password instead
                      </button>
                      <Link className="text-link" href="/auth/forgot-password">Forgot password?</Link>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
        {phase === "invite" && (
          <>
            <label className="field">
              Invitation type
              <select className="control" value={kind} onChange={(event) => setKind(event.target.value === "staff" ? "staff" : "owner")}>
                <option value="owner">Café owner</option>
                <option value="staff">Café staff</option>
              </select>
            </label>
            <label className="field">
              Invitation code
              <input className="control" ref={inviteInput} name="invite" autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="invite-help" required />
              <small id="invite-help">Paste the code your café owner or Motherboard sent you. We’ll email a separate six-digit code when you create your account.</small>
            </label>
          </>
        )}
        {phase === "code" && <CodeField />}
        {phase === "code" && <p className="subtle">{codeGuidance}</p>}
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <button className="button" disabled={!hydrated || pending}>
          {primaryLabel}
          {!noArrow && <ArrowRight size={17} aria-hidden="true" />}
        </button>
        {phase === "invite" && (
          <button type="button" className="button-secondary" disabled={pending} onClick={() => { setError(""); setPhase("initial"); }}>
            Edit account details
          </button>
        )}
        {phase === "code" && (
          <button type="button" className="button-secondary" disabled={pending} onClick={() => { setError(""); setPhase("initial"); }}>
            Change email or request a new code
          </button>
        )}
      </form>
      {mode === "login" && (
        <>
          <p className="auth-alt">{"Don't have an account? "}<Link className="text-link" href={signUpDestination(destination)}>Sign up</Link></p>
          <p className="auth-alt"><Link className="text-link" href="/auth/login?area=customer">Customer sign in</Link></p>
        </>
      )}
      {(mode === "signup" || mode === "recovery") && (
        <p className="auth-alt"><Link className="text-link" href="/auth/login">Back to sign in</Link></p>
      )}
    </div>
  );
}
