"use client";

import { useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Text } from "@astryxdesign/core/Text";
import { AuthCard } from "@/components/auth/frame";
import { EmailField, PasswordField, SubmitButton } from "@/components/auth/inputs";
import { credentialFailureMessage } from "@/components/auth/policy";
import { emailProblem, passes, passwordProblem, useField } from "@/components/auth/use-field";
import { useHydrated } from "@/components/auth/use-hydrated";
import { createClient } from "@/lib/supabase/client";

export function FounderLogin({ destination }: { destination: string }) {
  const hydrated = useHydrated();
  const email = useField(254);
  const password = useField(72);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || busy) return;
    if (!passes([email, emailProblem(email)], [password, passwordProblem(password)])) return;
    setBusy(true);
    setMessage("");
    try {
      const { auth } = await createClient();
      const { error } = await auth.signInWithPassword({
        email: email.value.trim(),
        password: password.value,
      });
      if (error) throw error;
      window.location.replace("/sign-in?next=" + encodeURIComponent(destination));
    } catch (failure) {
      setMessage(credentialFailureMessage(failure instanceof Error ? failure.message : ""));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Founder sign in" description="Use your approved Maître account and have your authenticator app ready.">
      <form method="post" noValidate onSubmit={submit}>
        <FormLayout defaultOptionality="required">
          <EmailField field={email} autoComplete="username" />
          <PasswordField field={password} />
          {message && <Banner status="error" role="alert" title={message} />}
          <SubmitButton label="Sign in" ready={hydrated} busy={busy} />
        </FormLayout>
      </form>
      <Text as="p" color="secondary">Local preview with fictional records.</Text>
    </AuthCard>
  );
}
