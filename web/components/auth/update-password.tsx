"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { PasswordField } from "./inputs";
import { useHydrated } from "./use-hydrated";

export function UpdatePassword() {
  const hydrated = useHydrated();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || pending) return;
    const password = String(new FormData(event.currentTarget).get("password"));
    setPending(true);
    setError("");
    const { error } = await createClient().auth.updateUser({ password });
    if (error) {
      setError(error.message);
      setPending(false);
      return;
    }
    window.location.replace("/protected");
  }

  return (
    <form className="stack" method="post" onSubmit={submit}>
      <header className="auth-heading"><h1>Set a new password</h1><p>Choose a password for your Motherboard account.</p></header>
      <PasswordField label="New password" newPassword />
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <button className="button" disabled={!hydrated || pending}>{pending ? "Saving…" : "Save password"}</button>
    </form>
  );
}
