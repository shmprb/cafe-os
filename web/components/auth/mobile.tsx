"use client";

import { HStack, StackItem } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import type { Field } from "./use-field";

export const DIAL_COUNTRIES = [
  { dial: "+91", country: "India", digits: 10 },
  { dial: "+1", country: "United States", digits: 10 },
  { dial: "+44", country: "United Kingdom", digits: 10 },
  { dial: "+971", country: "United Arab Emirates", digits: 9 },
  { dial: "+61", country: "Australia", digits: 9 },
  { dial: "+65", country: "Singapore", digits: 8 },
] as const;

export type DialCode = (typeof DIAL_COUNTRIES)[number]["dial"];

export function isDialCode(value: unknown): value is DialCode {
  return typeof value === "string" && DIAL_COUNTRIES.some((country) => country.dial === value);
}

export function normalizeMobile(
  dialInput: unknown,
  rawInput: unknown,
): { ok: true; dial: DialCode; digits: string; mobile: string } | { ok: false; error: string } {
  if (!isDialCode(dialInput)) return { ok: false, error: "Choose the country code for your mobile number." };
  const country = DIAL_COUNTRIES.find((item) => item.dial === dialInput);
  if (!country) return { ok: false, error: "Choose the country code for your mobile number." };
  const raw = typeof rawInput === "string" ? rawInput.trim() : "";
  if (!raw) return { ok: false, error: "Enter your mobile number." };
  if (!/^[0-9\s().-]+$/.test(raw)) {
    return { ok: false, error: "Use digits only for your mobile number." };
  }
  const digits = raw.replace(/\D/g, "");
  if (!digits) return { ok: false, error: "Enter your mobile number." };
  if (digits.length !== country.digits) {
    return { ok: false, error: `Enter a ${country.digits}-digit mobile number for ${country.dial}.` };
  }
  return { ok: true, dial: country.dial, digits, mobile: `${country.dial}${digits}` };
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
