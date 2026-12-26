"use client";

import { HStack, StackItem } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { DIAL_COUNTRIES, phoneNumber, type DialCode } from "@/lib/validation/typed";
import type { Field } from "./use-field";

export { DIAL_COUNTRIES, type DialCode };

export function isDialCode(value: unknown): value is DialCode {
  return DIAL_COUNTRIES.some((country) => country.dial === value);
}

/** The number to save, or what to change in the field. */
export function normalizeMobile(dial: DialCode, text: string): { ok: true; mobile: string } | { ok: false; error: string } {
  if (!text.trim()) return { ok: false, error: "Enter your mobile number." };
  const mobile = phoneNumber(text, dial);
  if (mobile) return { ok: true, mobile };
  const { country, digits } = DIAL_COUNTRIES.find((item) => item.dial === dial)!;
  return { ok: false, error: `Enter a ${digits}-digit mobile number from ${country}, or choose another country code.` };
}

export function MobileField({ field, dial, onDialChange }: { field: Field; dial: DialCode; onDialChange: (dial: DialCode) => void }) {
  return (
    <HStack gap={2} vAlign="start">
      <Selector
        label="Country code" width={112} value={dial}
        options={DIAL_COUNTRIES.map((country) => ({ value: country.dial, label: country.dial, description: country.country }))}
        onChange={(value) => { if (isDialCode(value)) { onDialChange(value); field.setProblem(""); } }}
      />
      <StackItem size="fill">
        <TextInput id={field.id} label="Mobile number" htmlName="mobile" type="tel" isRequired autoComplete="tel" value={field.value} onChange={field.change} status={field.status} />
      </StackItem>
    </HStack>
  );
}
