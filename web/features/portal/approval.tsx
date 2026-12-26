import type { Claim } from "@/lib/api";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { HStack, Layout, LayoutContent, LayoutFooter, VStack } from "@astryxdesign/core/Layout";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Dome } from "@/components/layout/brand";
import { dateTime, money, pointsText as points } from "@/components/loyalty/format";
import s from "./portal.module.css";

/** Staff ask, the customer answers. The dialog covers the page and only an answer closes it. */
export function ApprovalRequest({ claim, busy, problem, stale, onDecide }: { claim: Claim; busy: string; problem: string; stale: string; onDecide: (claim: Claim, op: "approve" | "decline") => void }) {
  return (
    <Dialog isOpen onOpenChange={() => {}} purpose="required" width={440} maxHeight="90dvh">
      <Layout
        header={<DialogHeader title={`${claim.item} for ${points(claim.cost)}`} subtitle={`${claim.outlet} asks you to approve ${claim.original ? "a corrected reward" : "a reward"}`} />}
        content={
          <LayoutContent>
            <VStack gap={4}>
              {problem && <Banner status="error" role="alert" title={problem} />}
              <MetadataList>
                <MetadataListItem label="Paid subtotal">{money(claim.amount)}</MetadataListItem>
                <MetadataListItem label="Expires">{dateTime(claim.expires)} (IST)</MetadataListItem>
              </MetadataList>
              <Text as="p">Approve only if you recognise this purchase.</Text>
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <VStack gap={2}>
              <Button variant="primary" size="lg" width="100%" label="Approve reward" isLoading={busy === `${claim.id}:approve`} isDisabled={Boolean(busy)} onClick={() => onDecide(claim, "approve")} />
              <Button size="lg" width="100%" label="Decline" isLoading={busy === `${claim.id}:decline`} isDisabled={Boolean(busy)} onClick={() => onDecide(claim, "decline")} />
              {/* Its line is always kept free, so the buttons never move under a thumb. */}
              <div className={s.line} role="status">{stale && <Text color="secondary">{stale}</Text>}</div>
            </VStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

/** What the customer shows at the counter once a reward is approved. The dome lifts when they have just said yes, and stays open after that. */
export function ApprovedReward({ claim, fresh }: { claim: Claim; fresh: boolean }) {
  return (
    <Card role="status" maxWidth={480}>
      <HStack gap={5} vAlign="center">
        <Dome size={72} className={fresh ? `${s.dome} ${s.lifting}` : s.dome} />
        <VStack gap={1}>
          <Heading level={2}>{claim.item}</Heading>
          <Text as="p">Approved. Staff can now complete your reward.</Text>
          <Text as="p" color="secondary">{points(claim.cost)} {claim.cost === 1 ? "is" : "are"} held for it.</Text>
        </VStack>
      </HStack>
    </Card>
  );
}
