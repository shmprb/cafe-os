"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { SideNavItem } from "@astryxdesign/core/SideNav";
import { createClient } from "@/lib/supabase/client";
import { founderHost } from "@/lib/site";

/** Signs out on this device. `nav` draws it as a row in the side navigation. */
export function SignOut({ customer = false, nav = false }: { customer?: boolean; nav?: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    if (pending) return;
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
      {nav
        ? <SideNavItem label="Sign out" icon={LogOut} onClick={signOut} isDisabled={pending} />
        : <Button label="Sign out" icon={<Icon icon={LogOut} size="sm" color="inherit" />} onClick={signOut} isLoading={pending} />}
      {error && <Banner status="error" title="Could not sign out. Please try again." />}
    </>
  );
}
