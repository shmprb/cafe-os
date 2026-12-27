"use client";

import { Button } from "@astryxdesign/core/Button";
import { SignOut } from "@/components/layout/sign-out";
import { AuthCard, AuthFrame } from "@/components/auth/frame";

export default function SetupError({ retry }: { retry: () => void }) {
  return (
    <AuthFrame actions={<SignOut />}>
      <AuthCard title="Setup did not load" description="Check your connection, then load it again. The steps you saved are kept.">
        <Button variant="primary" size="lg" label="Load again" onClick={retry} />
      </AuthCard>
    </AuthFrame>
  );
}
