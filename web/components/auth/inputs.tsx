"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { TextInput } from "@astryxdesign/core/TextInput";
import type { Field } from "./use-field";

export function EmailField({ field, autoComplete = "email" }: { field: Field; autoComplete?: string }) {
  return <TextInput id={field.id} label="Email address" htmlName="email" type="email" isRequired autoComplete={autoComplete} placeholder="name@example.com" value={field.value} onChange={field.change} status={field.status} />;
}

/** `beside` sits across from the switch that shows the password. */
export function PasswordField({ field, label = "Password", newPassword = false, beside }: { field: Field; label?: string; newPassword?: boolean; beside?: ReactNode }) {
  const [visible, setVisible] = useState(false);
  return (
    <VStack gap={2}>
      <TextInput
        id={field.id} label={label} htmlName="password" type={visible ? "text" : "password"} isRequired
        description={newPassword ? "At least 10 characters. Longer is safer." : undefined}
        autoCapitalize="none" hasSpellCheck={false} autoComplete={newPassword ? "new-password" : "current-password"}
        value={field.value} onChange={field.change} status={field.status}
      />
      <HStack hAlign="between" vAlign="center" gap={4} wrap="wrap">
        <CheckboxInput label="Show password" value={visible} onChange={setVisible} />
        {beside}
      </HStack>
    </VStack>
  );
}

export function CodeField({ field, label = "6-digit code", focus = false }: { field: Field; label?: string; focus?: boolean }) {
  return <TextInput id={field.id} label={label} htmlName="code" isRequired inputMode="numeric" autoComplete="one-time-code" hasAutoFocus={focus} value={field.value} onChange={field.change} status={field.status} />;
}

/** Cannot send the form until the page is ready, so nothing is posted by the browser itself. */
export function SubmitButton({ label, ready, busy }: { label: string; ready: boolean; busy: boolean }) {
  return <Button label={label} type={ready ? "submit" : "button"} variant="primary" size="lg" isDisabled={!ready} isLoading={busy} />;
}
