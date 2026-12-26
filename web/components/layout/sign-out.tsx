"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { founderHost } from "@/lib/site";

export function SignOut({ className = "button-secondary", customer = false }: { className?: string; customer?: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setPending(true);
    setError(false);
    const result = await createClient().auth.signOut({ scope: "local" });
    if (result.error) {
      setError(true);
      setPending(false);
      return;
    }
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith("cafe-os:")) sessionStorage.removeItem(key);
      }
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("cafe-os:")) localStorage.removeItem(key);
      }
    } finally {
      window.location.replace(window.location.hostname === founderHost ? "/sign-in" : customer ? "/auth/login?area=customer" : "/auth/login");
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={signOut} disabled={pending}>
        <LogOut size={17} aria-hidden="true" />
        {pending ? "Signing out." : "Sign out"}
      </button>
      {error && <p className="notice notice-error" role="alert">Could not sign out. Please try again.</p>}
    </>
  );
}
