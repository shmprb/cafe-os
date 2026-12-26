"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";

/** Choosing a period loads its figures straight away. */
export function Period({ days }: { days: number }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [shown, show] = useOptimistic(String(days));
  return (
    <SegmentedControl label="Reporting period" value={shown} onChange={(value) => start(() => { show(value); router.push("/admin?days=" + value, { scroll: false }); })}>
      {[7, 30, 90].map((n) => <SegmentedControlItem key={n} value={String(n)} label={`${n} days`} />)}
    </SegmentedControl>
  );
}
