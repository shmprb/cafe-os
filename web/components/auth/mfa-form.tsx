"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { Banner } from "@astryxdesign/core/Banner";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { createClient } from "@/lib/supabase/client";
import { SignOut } from "@/components/layout/sign-out";
import { AuthCard } from "./frame";
import { CodeField, SubmitButton } from "./inputs";
import { codeProblem, digits, passes, useField } from "./use-field";
import { useHydrated } from "./use-hydrated";
import { authFailureMessage } from "./policy";

type Enrollment = { id: string; qr_code: string; secret: string };

export function MfaForm({ factor, destination, unavailable }: { factor?: string; destination: string; unavailable: boolean }) {
  const hydrated = useHydrated();
  const code = useField(6, digits);
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const factorId = factor ?? enrollment?.id;
  const founder = destination === "/founder" || destination.startsWith("/admin");
  const recovering = destination === "/auth/update-password";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || busy) return;
    if (factorId && !passes([code, codeProblem(code)])) return;
    setBusy(true);
    setError("");
    try {
      const { auth: { mfa } } = await createClient();
      if (factorId) {
        const { error } = await mfa.challengeAndVerify({ factorId, code: code.value });
        if (error) throw error;
        window.location.replace(destination);
        return;
      }

      // A set-up that was started and never finished blocks a new one. They are looked up now, so pressing again always works.
      const { data: known, error: unread } = await mfa.listFactors();
      if (unread) throw unread;
      for (const { id, factor_type, status } of known.all) {
        if (factor_type !== "totp" || status === "verified") continue;
        const { error } = await mfa.unenroll({ factorId: id });
        if (error) throw error;
      }
      const { data, error } = await mfa.enroll({ factorType: "totp", issuer: "Maître" });
      if (error) throw error;
      const qrMarkup = data.totp.qr_code.slice(data.totp.qr_code.indexOf(",") + 1).trim();
      const qr_code = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qrMarkup);
      setEnrollment({ id: data.id, secret: data.totp.secret, qr_code });
    } catch (err) {
      setError(authFailureMessage(err instanceof Error ? err.message : "The code was not checked. Try again.", "mfa"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={factor ? "Confirm it is you" : "Set up two-step verification"}
      description={factor
        ? recovering
          ? "Your email code is confirmed. Enter the code your authenticator app shows now, then choose a new password."
          : "Enter the code your authenticator app shows now."
        : founder
          ? "Founder accounts need an authenticator app. It shows a new six-digit code each time you sign in."
          : "Owner accounts need an authenticator app. It shows a new six-digit code each time you sign in."}
    >
      {unavailable ? <Banner status="error" role="alert" title="Could not check your authenticator. Refresh this page to try again." /> : (
        <form method="post" noValidate onSubmit={submit}>
          <FormLayout defaultOptionality="required">
            {enrollment && (
              <VStack gap={4}>
                <Text as="p">Scan this with your authenticator app, then enter the code it shows. If the app is on this phone, copy the setup key into it.</Text>
                <Image src={enrollment.qr_code.trimEnd()} width={185} height={185} alt="Authenticator setup QR code" unoptimized />
                <Collapsible trigger="Show manual setup key" defaultIsOpen={false}>
                  <CodeBlock code={enrollment.secret} hasLanguageLabel={false} isWrapped width="100%" />
                </Collapsible>
              </VStack>
            )}
            {factorId && <CodeField field={code} label="Authenticator code" focus={Boolean(factor)} />}
            {error && <Banner status="error" role="alert" title={error} />}
            <SubmitButton label={factorId ? "Verify code" : "Set up authenticator"} ready={hydrated} busy={busy} />
          </FormLayout>
        </form>
      )}
      <Text as="p" color="secondary">Each code lasts 30 seconds. If one is refused, wait for the next. {founder ? "If you lose your authenticator, contact your platform administrator." : "If you lose your authenticator, contact Maître so we can confirm who you are."} Never share setup keys or codes.</Text>
      <div><SignOut /></div>
    </AuthCard>
  );
}
