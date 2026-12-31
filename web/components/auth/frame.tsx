import type { ReactNode } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Brand } from "@/components/layout/brand";
import { SideStage } from "./stage";
import s from "./stage.module.css";

/** The page around signing in and setting up. `actions` sit across from the brand. */
export function AuthFrame({ children, founder = false, customer = false, actions }: { children: ReactNode; founder?: boolean; customer?: boolean; actions?: ReactNode }) {
  const brand = founder ? <Brand /> : <Link href="/" label="Maître home" color="inherit"><Brand /></Link>;
  const stage = !founder && !actions; // The founder site serves no public pictures.
  return (
    <div className={s.frame} data-stage={stage || undefined}>
      {stage && <SideStage customer={customer} />}
      <Center role="main" axis={actions ? "horizontal" : "both"} minHeight="100dvh" padding={6}>
        <VStack gap={6} width="100%" maxWidth={actions ? 640 : 440}>
          <HStack hAlign={actions ? "between" : "center"} vAlign="center" gap={4}>{brand}{actions}</HStack>
          {children}
        </VStack>
      </Center>
    </div>
  );
}

/** One step of signing in or setting up: its name, what it is for, then the form. */
export function AuthCard({ title, description, before, children }: { title: string; description?: ReactNode; before?: ReactNode; children?: ReactNode }) {
  return (
    <Card padding={6} width="100%">
      <VStack gap={6}>
        {before}
        <VStack gap={1}>
          <Heading level={1} aria-live="polite">{title}</Heading>
          {description && <Text as="p" color="secondary">{description}</Text>}
        </VStack>
        {children}
      </VStack>
    </Card>
  );
}
