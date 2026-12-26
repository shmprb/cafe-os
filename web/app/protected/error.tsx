"use client";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/Layout";
import { EmptyState } from "@astryxdesign/core/EmptyState";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return (
    <VStack role="alert">
      <EmptyState
        headingLevel={1} title="This screen did not load"
        description="Check your connection, then load it again. If you were saving a receipt, look for it in Transactions before you save it again."
        actions={<Button variant="primary" label="Load again" onClick={reset} />}
      />
    </VStack>
  );
}
