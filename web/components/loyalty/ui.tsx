import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { meaningOf, type Balance, type Claim } from "@/lib/api";
import { message } from "./format";

export { PageHeader as FlowHeader } from "@/components/layout/page";

export function PanelTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return <VStack gap={1}><Heading level={2}>{title}</Heading>{children && <Text as="p" color="secondary">{children}</Text>}</VStack>;
}

export function Empty({ title, description, href, action }: { title: string; description: string; href?: string; action?: string }) {
  return <EmptyState headingLevel={2} title={title} description={description} actions={href && action ? <Button label={action} href={href} /> : undefined} />;
}

const tones = { error: "error", good: "success", info: "info" } as const;
export function Notice({ children, tone = "error" }: { children: React.ReactNode; tone?: keyof typeof tones }) {
  return <Banner status={tones[tone]} title={children} role={tone === "error" ? "alert" : "status"} />;
}

/**
 * The words for a failed call. None when the sign-in ended: the frame around every screen says that once.
 * `lost` replaces the words for a lost connection where nothing was being changed.
 */
export function failureText(failure: unknown, lost?: string) {
  const meaning = meaningOf(failure);
  return meaning === "signed_out" || meaning === "two_step" ? "" : meaning === "unknown" && lost ? lost : message(failure);
}

/** A list that did not load: why, and a way to ask again. */
export function NotLoaded({ failure, retry }: { failure: unknown; retry: () => void }) {
  const text = failureText(failure, "This did not load. Check the connection and try again.");
  return text ? <Banner status="error" role="alert" title={text} endContent={<Button label="Try again" size="sm" onClick={retry} />} /> : null;
}

export function Balances({ balance }: { balance: Balance }) {
  return (
    <MetadataList orientation="horizontal">
      <MetadataListItem label="Available">{balance.available.toLocaleString("en-IN")}</MetadataListItem>
      <MetadataListItem label="Pending">{balance.pending.toLocaleString("en-IN")}</MetadataListItem>
      <MetadataListItem label="Held">{balance.reserved.toLocaleString("en-IN")}</MetadataListItem>
    </MetadataList>
  );
}

const badges = {
  requested: "warning", approved: "success", completed: "success", corrected: "info",
  declined: "error", reversed: "error", expired: "neutral",
} as const;
export function Status({ status }: { status: Claim["status"] | "corrected" | "reversed" }) {
  const label = status === "requested" ? "Awaiting approval" : status[0].toUpperCase() + status.slice(1);
  return <Badge variant={badges[status as keyof typeof badges] ?? "neutral"} label={label} />;
}
