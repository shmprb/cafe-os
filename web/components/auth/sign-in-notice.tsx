"use client";
import { useSyncExternalStore } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { signInState } from "@/lib/api";
import s from "./sign-in-notice.module.css";

/** Said once, for every screen. Reloading lets the server choose the right sign-in page and the way back to this one. */
export function SignInNotice() {
  const ended = useSyncExternalStore(signInState.subscribe, signInState.get, () => null);
  return (
    <div className={s.notice} role="alert">
      {ended && <Banner
        status="warning"
        elevation="med"
        title={ended === "two_step" ? "Two-step sign-in is needed" : "Your sign-in has ended"}
        description={ended === "two_step" ? "Enter the code from your authenticator app to carry on." : "Nothing more is saved until you sign in again."}
        endContent={<Button label={ended === "two_step" ? "Enter code" : "Sign in"} variant="primary" onClick={() => window.location.reload()} />}
      />}
    </div>
  );
}
