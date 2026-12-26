"use client";

import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { VStack } from "@astryxdesign/core/Layout";
import { PortalFrame } from "@/features/portal/frame";

export default function PortalError({ reset }: { reset: () => void }) {
  return (
    <PortalFrame>
      <VStack role="alert">
        <EmptyState
          headingLevel={1}
          title="Your points did not load"
          description="They are saved with the restaurant. Check your internet connection, then try again."
          actions={<Button variant="primary" label="Try again" onClick={reset} />}
        />
      </VStack>
    </PortalFrame>
  );
}
