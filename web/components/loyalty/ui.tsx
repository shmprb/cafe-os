import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { DateInput } from "@astryxdesign/core/DateInput";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import type { Balance, Claim } from "@/lib/api";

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

type IsoDate = NonNullable<React.ComponentProps<typeof DateInput>["value"]>;
export function ReceiptFields({ daily, date, receipt, series, onDate, onReceipt, onSeries, disabled }: {
  daily: boolean; date: string; receipt: string; series: string; onDate: (value: string) => void;
  onReceipt: (value: string) => void; onSeries: (value: string) => void; disabled?: boolean;
}) {
  return (
    <Grid columns={{ minWidth: 180 }} gap={4}>
      <TextInput label="POS receipt number" isRequired value={receipt} hasSpellCheck={false} autoComplete="off" onChange={(value) => onReceipt(value.slice(0, 64))} isDisabled={disabled} />
      {daily && <>
        <DateInput label="Business date (IST)" isRequired value={(date || undefined) as IsoDate | undefined} onChange={(value) => onDate(value ?? "")} isDisabled={disabled} />
        <TextInput label="Receipt series" isRequired value={series} description="Letters, digits, hyphens or underscores" placeholder="TILL1" autoCapitalize="characters" hasSpellCheck={false} autoComplete="off" onChange={(value) => onSeries(value.toUpperCase().slice(0, 20))} isDisabled={disabled} />
      </>}
    </Grid>
  );
}
