import type { ReactNode } from "react";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { MediaTheme } from "@astryxdesign/core/theme";
import { Dome } from "./brand";
import s from "./notice.module.css";

/** A whole page with one thing to say: a wrong address, or a page that failed. It needs no pictures and no data. */
export function Notice({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <MediaTheme mode="dark">
      <main className={s.notice}>
        <VStack gap={6} hAlign="center" maxWidth={480}>
          <Dome size={112} className={s.dome} />
          <VStack gap={2} hAlign="center">
            <Heading level={1} type="display-3" justify="center" textWrap="balance">{title}</Heading>
            <Text as="p" type="large" weight="normal" color="secondary" justify="center" textWrap="balance">{description}</Text>
          </VStack>
          <HStack gap={3} wrap="wrap" hAlign="center">{children}</HStack>
        </VStack>
      </main>
    </MediaTheme>
  );
}
