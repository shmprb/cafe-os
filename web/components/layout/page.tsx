import type { ReactNode } from "react";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import s from "./page.module.css";

/** The one place a screen's width is decided: "work" for tables, boards and shelves, "record" for forms, settings and reading. */
export function Page({ width = "work", children }: { width?: "work" | "record"; children: ReactNode }) {
  return <div className={s.page} data-width={width}>{children}</div>;
}

/** Every screen opens the same way: its name, one optional line, and the page's own controls. */
export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <HStack hAlign="between" vAlign="end" gap={4} wrap="wrap">
      <VStack gap={1} maxWidth={640}>
        <Heading level={1}>{title}</Heading>
        {description && <Text as="p" color="secondary">{description}</Text>}
      </VStack>
      {children}
    </HStack>
  );
}

/** A titled block of a page. No border: space and the heading separate it. */
export function PageSection({ title, description, actions, children }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <VStack as="section" gap={4}>
      <HStack hAlign="between" vAlign="end" gap={4} wrap="wrap">
        <VStack gap={1} maxWidth={640}>
          <Heading level={2}>{title}</Heading>
          {description && <Text as="p" color="secondary">{description}</Text>}
        </VStack>
        {actions}
      </HStack>
      {children}
    </VStack>
  );
}
