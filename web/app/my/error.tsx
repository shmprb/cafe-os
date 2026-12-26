"use client";

import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { VStack } from "@astryxdesign/core/Layout";
import { PortalFrame, useIsPortalPage } from "@/features/portal/frame";

export default function PortalError({ reset }: { reset: () => void }) {
  const framed = useIsPortalPage();
  const problem = (
    <VStack role="alert">
      <EmptyState
        headingLevel={1}
        title={framed ? "Your points did not load" : "This page did not load"}
        description={framed ? "They are saved with the restaurant. Check your internet connection, then try again." : "Check your internet connection, then try again."}
        actions={<Button variant="primary" label="Try again" onClick={reset} />}
      />
    </VStack>
  );
  // The customer's pages are already inside the frame. Other addresses under /my draw their own, which failed with them.
  return framed ? problem : <PortalFrame>{problem}</PortalFrame>;
}
