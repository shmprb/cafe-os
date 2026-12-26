import { Suspense } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { Page, PageHeader, PageSection } from "@/components/layout/page";
import { Period } from "@/features/admin/period";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { ActivityList, LoadError, dateLabel, formatCount, timeLabel } from "@/features/admin/ui";
import { overviewDays } from "@/lib/validation/admin";
import type { Overview } from "@/features/admin/types";

export const metadata = { title: "Overview" };

type Query = { searchParams: Promise<{ days?: string | string[] }> };

function Figure({ label, value, children }: { label: string; value: number; children: React.ReactNode }) {
  return (
    <Card>
      <VStack gap={1}>
        <Text color="secondary">{label}</Text>
        <Text type="display-3" hasTabularNumbers>{formatCount(value)}</Text>
        {children}
      </VStack>
    </Card>
  );
}
const note = (text: string) => <Text type="supporting" color="secondary">{text}</Text>;

function comparison(now: number, before: number, days: number) {
  const earlier = `the ${days} days before`;
  if (!before) return `None registered in ${earlier}.`;
  if (now === before) return `The same number as ${earlier}.`;
  return `${formatCount(Math.abs(now - before))} ${now > before ? "more" : "fewer"} than ${earlier}, which had ${formatCount(before)}.`;
}

async function Dashboard({ searchParams }: Query) {
  const days = overviewDays((await searchParams).days);
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_admin_overview", { p_days: days });
  if (error || !data) return <VStack gap={8}><PageHeader title="Overview" /><LoadError /></VStack>;
  const d = data as Overview;
  return (
    <VStack gap={8}>
      <PageHeader title="Overview" description={`As of ${timeLabel(d.as_of)} IST`} />
      <PageSection title="Waiting for you">
        <Grid columns={{ minWidth: 240, max: 3 }} gap={4}>
          <Figure label={d.open_enquiries === 1 ? "Open enquiry" : "Open enquiries"} value={d.open_enquiries}><Link hasUnderline href="/founder">Open inbox</Link></Figure>
          <Figure label={d.pending_reviews === 1 ? "Business to review" : "Businesses to review"} value={d.pending_reviews}><Link hasUnderline href="/admin/businesses?review=pending">See all, including inactive</Link></Figure>
        </Grid>
      </PageSection>
      <PageSection title="Totals">
        <Grid columns={{ minWidth: 240, max: 3 }} gap={4}>
          <Figure label="Registered businesses" value={d.businesses}>{note(`${formatCount(d.active_businesses)} active, ${formatCount(d.inactive_businesses)} inactive`)}</Figure>
          <Figure label="Active outlets" value={d.outlets}>{note("At active businesses")}</Figure>
          <Figure label="Loyalty memberships" value={d.loyalty_customers}>{note("At active businesses. A customer linked to two businesses counts twice.")}</Figure>
        </Grid>
      </PageSection>
      <PageSection title="New businesses" description={`Counted from ${dateLabel(d.period_start)}, IST. Today is included so far.`} actions={<Period days={days} />}>
        <HStack gap={4} vAlign="center">
          <Text type="display-3" hasTabularNumbers>{formatCount(d.registrations)}</Text>
          <Text>{comparison(d.registrations, d.previous_registrations, days)}</Text>
        </HStack>
      </PageSection>
      <Grid columns={{ minWidth: 300, max: 2 }} gap={8}>
        <PageSection title={`Activity in these ${days} days`} description="The latest 12 entries.">
          <ActivityList activity={d.activity} empty="Nothing recorded in this period. Reviews, enquiries and record views appear here." />
        </PageSection>
        <PageSection title="Billing">
          <Banner status="info" title="Simulated billing only" description="No money has been collected through this service." />
          <MetadataList>
            <MetadataListItem label="Real revenue">Not connected</MetadataListItem>
            <MetadataListItem label="Active simulated plans">{formatCount(d.simulated_plans)}</MetadataListItem>
          </MetadataList>
        </PageSection>
      </Grid>
    </VStack>
  );
}

export default function AdminPage(props: Query) {
  return <Page><Suspense fallback={<VStack gap={8}><PageHeader title="Overview" /><Spinner label="Loading totals" /></VStack>}><Dashboard {...props} /></Suspense></Page>;
}
