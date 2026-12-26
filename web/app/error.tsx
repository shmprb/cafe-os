"use client";
import { Button } from "@astryxdesign/core/Button";
import { Notice } from "@/components/layout/notice";

export default function PageError({ retry }: { retry: () => void }) {
  return (
    <Notice title="This page did not load" description="Check your internet connection, then load it again.">
      <Button label="Load again" variant="primary" size="lg" onClick={retry} />
    </Notice>
  );
}
