"use client";

import { useState, type ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Spinner } from "@astryxdesign/core/Spinner";
import { message } from "@/components/loyalty/format";
import { meaningOf } from "@/lib/api";
import type { LiveState } from "@/lib/live";
import { keepFocus } from "./focus";


const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** The words for a change that failed. Empty when the sign-in has ended, because the frame says that. */
export function explain(failure: unknown, unknown: string) {
  const meaning = meaningOf(failure);
  if (meaning === "signed_out" || meaning === "two_step") return "";
  return meaning === "unknown" ? unknown : message(failure);
}

/** One quiet line while checks fail and older data is still on screen. */
export function staleLine({ data, failure, at }: LiveState<unknown>) {
  if (!failure || data === undefined || at === null) return "";
  return ["unknown", "refused"].includes(meaningOf(failure)) ? `Not updated since ${clock.format(at)}. Trying again.` : "";
}

/**
 * Shows what a read brought. Data stays while later checks fail. Only a first load that failed shows an error, always with a way to
 * try again, and only an end of access takes data away.
 */
export function Loaded<T>({ live, loading, failed, children }: { live: LiveState<T> & { check: () => Promise<void> }; loading: string; failed: string; children: (data: T) => ReactNode }) {
  const [trying, setTrying] = useState(false);
  if (live.data !== undefined && !(live.failure && meaningOf(live.failure) === "no_access")) return children(live.data);
  if (!live.failure) return <Spinner label={loading} />;
  if (!explain(live.failure, failed)) return null;
  async function again() {
    setTrying(true);
    await live.check();
    setTrying(false);
    keepFocus();
  }
  return (
    <Banner
      status="error"
      role="alert"
      title={failed}
      description={meaningOf(live.failure) === "unknown" ? "Check your internet connection." : message(live.failure)}
      endContent={<Button label="Try again" size="sm" isLoading={trying} onClick={() => void again()} />}
    />
  );
}
