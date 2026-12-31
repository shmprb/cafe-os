"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Notice } from "@/components/loyalty/ui";
import { useProblems } from "@/features/marketing/shared";
import { callOnce } from "@/lib/api";
import { limit, phoneNumber } from "@/lib/validation/typed";
import { explain } from "./freshness";

export function JoinCafe({ cafe, name, email, returnTo }: { cafe: string; name: string; email: string; returnTo?: string }) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { passes, status, clear, keep } = useProblems<"name" | "phone" | "agree">();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const phone = phoneNumber(mobile);
    if (!passes({
      ...(!fullName.trim() ? { name: "Enter your name." } : {}),
      ...(!phone ? { phone: "Enter your Indian mobile number." } : {}),
      ...(!agree ? { agree: "Confirm that you want to join." } : {}),
    })) return;
    setBusy(true);
    try {
      await callOnce("cafe_join_loyalty", { c: cafe, p_name: fullName.trim(), p_phone: phone, agree });
      if (returnTo) router.replace(returnTo);
      router.refresh();
    } catch (failure) {
      setError(explain(failure, "Check your connection and try again."));
      setBusy(false);
    }
  }

  return <form method="post" noValidate onSubmit={submit}>
    <VStack gap={3}>
      <Text>Signed in as {email}. Use the mobile number you give at checkout.</Text>
      {error && <Notice>{error}</Notice>}
      <TextInput ref={keep("name")} label="Name" isRequired autoComplete="name" value={fullName} status={status("name")}
        isDisabled={busy} onChange={(value) => { setFullName(limit(value, 100)); clear(); }} />
      <TextInput ref={keep("phone")} label="Mobile number" isRequired type="tel" autoComplete="tel" value={mobile} status={status("phone")}
        isDisabled={busy} onChange={(value) => { setMobile(limit(value, 24)); clear(); }} />
      <CheckboxInput ref={keep("agree")} label={`I agree to join the loyalty programme at ${name}.`} value={agree} status={status("agree")}
        isDisabled={busy} onChange={(checked) => { setAgree(checked); clear(); }} />
      <Button type="submit" variant="primary" label="Join and see my points" isLoading={busy} />
    </VStack>
  </form>;
}
