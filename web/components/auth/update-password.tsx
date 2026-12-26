"use client";

import { useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { createClient } from "@/lib/supabase/client";
import { AuthCard } from "./frame";
import { PasswordField, SubmitButton } from "./inputs";
import { credentialFailureMessage } from "./policy";
import { passes, passwordProblem, useField } from "./use-field";
import { useHydrated } from "./use-hydrated";

export function UpdatePassword() {
  const hydrated = useHydrated();
  const password = useField(72);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || pending) return;
    if (!passes([password, passwordProblem(password, true)])) return;
    setPending(true);
    setError("");
    try {
      const { auth } = await createClient();
      const { error } = await auth.updateUser({ password: password.value });
      if (error) throw error;
      window.location.replace("/protected");
    } catch (failure) {
      setError(credentialFailureMessage(failure instanceof Error ? failure.message : ""));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title="Choose a new password">
      <form method="post" noValidate onSubmit={submit}>
        <FormLayout defaultOptionality="required">
          <PasswordField field={password} label="New password" newPassword />
          {error && <Banner status="error" role="alert" title={error} />}
          <SubmitButton label="Save password" ready={hydrated} busy={pending} />
        </FormLayout>
      </form>
    </AuthCard>
  );
}
