"use client";

import { Step, Stepper } from "@astryxdesign/core/Stepper";

/** Where the person is in a short sequence. */
export function Steps({ label, names, now }: { label: string; names: string[]; now: number }) {
  return (
    <Stepper label={label} activeStep={now} horizontalOptions={{ minimumStepWidth: 112, collapsedVariant: "withLabel" }}>
      {names.map((name, i) => <Step key={name} step={i} label={name} />)}
    </Stepper>
  );
}
