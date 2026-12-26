"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { createClient } from "@/lib/supabase/client";
import { cleanCode } from "@/lib/validation/typed";
import { CodeField, EmailField, PasswordField, SubmitButton } from "./inputs";
import { MobileField, normalizeMobile, type DialCode } from "./mobile";
import { useHydrated } from "./use-hydrated";
import { codeProblem, digits, emailProblem, passes, passwordProblem, useField } from "./use-field";
import { AuthCard } from "./frame";
import { Steps } from "./steps";
import { authFailureMessage, credentialFailureMessage, type AuthErrorContext } from "./policy";
import { signUpDestination } from "./destinations";

type Mode = "login" | "customer" | "signup" | "recovery";

function Other({ children, href, link }: { children: ReactNode; href: string; link: string }) {
  return <Text as="p" color="secondary">{children} <Link href={href}>{link}</Link></Text>;
}

export function CredentialForm({ mode, destination, initialKind }: { mode: Mode; destination: string; initialKind?: string }) {
  const hydrated = useHydrated();
  const [phase, setPhase] = useState<"initial" | "invite" | "code">("initial");
  const [otpLogin, setOtpLogin] = useState(false);
  const [dial, setDial] = useState<DialCode>("+91");
  const fullName = useField(120);
  const email = useField(254);
  const mobile = useField(40);
  const password = useField(72);
  const inviteCode = useField(200, cleanCode);
  const code = useField(6, digits);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState(initialKind === "staff" ? "staff" : "owner");
  const signingUp = mode === "signup";
  const step = phase === "initial" ? 0 : phase === "invite" ? 1 : 2;
  const title = phase === "invite" ? "Enter your invitation code" : phase === "code" ? "Check your email" : {
    login: "Sign in",
    customer: "See your points and rewards",
    signup: "Create your account",
    recovery: "Reset your password",
  }[mode];
  const recipient = <Text weight="semibold" color="primary" wordBreak="break-word">{email.value.trim().toLowerCase()}</Text>;
  const description = phase === "invite"
    ? <>It must be the invitation sent to {recipient}.</>
    : phase === "code" ? (mode === "recovery"
      ? <>If {recipient} has a Maître account, a six-digit code is on its way.</>
      : <>We sent a six-digit code to {recipient}.</>)
    : {
      login: "For restaurant owners and staff.",
      customer: "We email you a six-digit code to sign in. There is no password.",
      signup: "Maître is by invitation. Use the email address your invitation was sent to and keep the code ready for the next step.",
      recovery: "We email you a six-digit code, then you choose a new password. Owners also need their authenticator app.",
    }[mode];
  const codeGuidance = mode === "recovery"
    ? "The code expires and works once. If it is refused, request a new one. Lost your authenticator? Contact Maître so we can confirm who you are. Never share codes or setup keys."
    : signingUp
      ? "The code expires and works once. Invitations expire too. If yours has, ask the restaurant owner or Maître for a replacement invitation."
      : "The code expires and works once. If it is refused, check the email address and request a new one. Never share it, even with restaurant staff.";
  const primaryLabel = phase === "code"
    ? "Verify email code"
    : phase === "invite"
      ? "Create account"
      : signingUp
        ? "Continue"
        : mode === "login" && !otpLogin ? "Sign in" : "Email me a code";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || pending) return;
    const address = email.value.trim().toLowerCase();
    const phone = normalizeMobile(dial, mobile.value);
    const invitation = inviteCode.value.trim().toLowerCase();

    if (phase === "initial") {
      const usesPassword = signingUp || (mode === "login" && !otpLogin);
      if (!passes(
        [fullName, signingUp && !fullName.value.trim() && "Enter your full name."],
        [email, emailProblem(email)],
        [mobile, signingUp && !phone.ok && phone.error],
        [password, usesPassword && passwordProblem(password, signingUp)],
      )) return;
      if (signingUp) {
        setError("");
        setPhase("invite");
        return;
      }
    } else if (phase === "invite") {
      if (!passes([inviteCode, !/^[0-9a-f]{64}$/.test(invitation) && "Paste the 64-character invitation code."])) return;
    } else if (!passes([code, codeProblem(code)])) return;

    const joinPath = "/onboarding?kind=" + kind;
    setPending(true);
    setError("");
    try {
      const { auth } = await createClient();
      if (phase === "code") {
        const { error } = await auth.verifyOtp({
          email: address, token: code.value, type: mode === "recovery" ? "recovery" : "email",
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
          const { error } = await auth.signInWithPassword({ email: address, password: password.value });
          if (error) throw error;
          window.location.replace(destination);
          return;
        }
      } else if (mode === "signup") {
        if (!phone.ok) throw new Error(phone.error);
        const { data, error } = await auth.signUp({
          email: address,
          password: password.value,
          options: { data: { full_name: fullName.value.trim(), mobile: phone.mobile } },
        });
        if (error) throw error;
        try {
          sessionStorage.setItem("cafe-os:invite", JSON.stringify({ code: invitation, email: address, kind }));
        } catch {
          // This browser keeps nothing between pages: the next one asks for the code again.
        }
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

      password.change("");
      code.change("");
      setPhase("code");
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      if (phase === "code") {
        const context: AuthErrorContext = mode === "recovery" ? "recovery" : mode === "signup" ? "invite" : "code";
        setError(authFailureMessage(raw, context));
      } else {
        setError(credentialFailureMessage(raw));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard
      title={title} description={description}
      before={signingUp && <Steps label="Creating your account" names={["Your details", "Invitation", "Email code"]} now={step} />}
    >
      <form method="post" noValidate onSubmit={submit}>
        <FormLayout defaultOptionality="required">
          {phase === "initial" && (
            <>
              {signingUp && <TextInput id={fullName.id} label="Full name" htmlName="full_name" isRequired autoComplete="name" value={fullName.value} onChange={fullName.change} status={fullName.status} />}
              <EmailField field={email} />
              {signingUp && <MobileField field={mobile} dial={dial} onDialChange={setDial} />}
              {signingUp && <PasswordField field={password} newPassword />}
              {mode === "login" && !otpLogin && <PasswordField field={password} beside={<Link href="/auth/forgot-password">Forgot password?</Link>} />}
            </>
          )}
          {phase === "invite" && (
            <>
              <RadioList label="Invitation type" htmlName="kind" orientation="horizontal" value={kind} onChange={(value: string) => setKind(value)}>
                <RadioListItem label="Owner" value="owner" />
                <RadioListItem label="Staff" value="staff" />
              </RadioList>
              <TextInput
                id={inviteCode.id} label="Invitation code" htmlName="invite" isRequired hasAutoFocus autoComplete="off" autoCapitalize="none" hasSpellCheck={false}
                description={`Paste all 64 characters. ${kind === "staff" ? "The restaurant owner" : "Maître"} gave you this code. Next, we email you a separate six-digit code.`}
                value={inviteCode.value} onChange={inviteCode.change} status={inviteCode.status}
              />
            </>
          )}
          {phase === "code" && <CodeField field={code} focus />}
          {error && <Banner status="error" role="alert" title={error} />}
          <SubmitButton label={primaryLabel} ready={hydrated} busy={pending} />
          {phase !== "initial" && (
            <Button
              label={phase === "invite" ? "Edit account details" : "Change email or request a new code"} size="lg" isDisabled={pending}
              onClick={() => { setError(""); setPhase("initial"); }}
            />
          )}
          {phase === "initial" && mode === "login" && (
            <>
              <Divider label="or" />
              <Button
                label={otpLogin ? "Use my password instead" : "Email me a code instead"} size="lg" isDisabled={!hydrated || pending}
                onClick={() => { setOtpLogin(!otpLogin); setError(""); password.change(""); }}
              />
            </>
          )}
        </FormLayout>
      </form>
      {phase === "code" && <Text as="p" color="secondary">{codeGuidance}</Text>}
      <VStack gap={1}>
        {mode === "login" && (
          <>
            <Other href={signUpDestination(destination)} link="Create your account">Have an invitation?</Other>
            <Other href="/auth/login?area=customer" link="Customer sign in">Collecting points?</Other>
          </>
        )}
        {mode === "customer" && <Other href="/auth/login" link="Team sign in">Work at the restaurant?</Other>}
        {signingUp && <Other href="/auth/login" link="Back to sign in">Already have an account?</Other>}
        {mode === "recovery" && <Other href="/auth/login" link="Back to sign in">Remembered it?</Other>}
      </VStack>
    </AuthCard>
  );
}
