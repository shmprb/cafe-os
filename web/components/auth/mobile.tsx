"use client";

import { useId } from "react";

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
  if (!isDialCode(dialInput)) return { ok: false, error: "Choose a valid country dial code." };
  const country = DIAL_COUNTRIES.find((item) => item.dial === dialInput);
  if (!country) return { ok: false, error: "Choose a valid country dial code." };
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

export function MobileField({
  dial,
  onDialChange,
}: {
  dial: DialCode;
  onDialChange: (dial: DialCode) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Mobile Number</label>
      <div className="auth-phone" data-dial={dial}>
        <select
          className="control"
          name="dial"
          aria-label="Country dial code"
          value={dial}
          onChange={(event) => {
            if (isDialCode(event.target.value)) onDialChange(event.target.value);
          }}
        >
          {DIAL_COUNTRIES.map((country) => (
            <option key={country.dial} value={country.dial} title={country.country}>
              {country.dial}
            </option>
          ))}
        </select>
        <input
          id={id}
          className="control"
          name="mobile"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="Enter mobile number"
          maxLength={24}
          required
        />
      </div>
    </div>
  );
}
