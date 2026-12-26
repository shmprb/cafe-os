"use client";

import { useState } from "react";
import { Selector } from "@astryxdesign/core/Selector";
import type { Outlet } from "@/lib/api";

/** Submits with its form as `mode`. */
export function ReceiptMode({ value = "unique" }: { value?: Outlet["numbering"] }) {
  const [mode, setMode] = useState<string>(value);
  return (
    <Selector
      label="POS receipt numbering" htmlName="mode" value={mode} width="100%"
      description="If numbers restart, staff also enter the business date and series. This is locked after the first sale."
      options={[{ value: "unique", label: "Every number is unique" }, { value: "daily", label: "Numbers restart each day" }]}
      onChange={(next) => next && setMode(next)}
    />
  );
}
