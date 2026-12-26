import { Suspense } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { Page, PageHeader, PageSection } from "@/components/layout/page";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { businessId } from "@/lib/validation/admin";
import { PurchaseTable } from "@/features/admin/tables";
import { ActivityList, Detail, LoadError, Review, dateLabel, formatCount, moneyLabel, timeLabel, words } from "@/features/admin/ui";
import type { BusinessDetail } from "@/features/admin/types";

export const metadata = { title: "Business record" };

function Frame({ title, description, status, children }: { title: string; description?: string; status?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <VStack gap={8}>
      <VStack gap={3} hAlign="start">
        <Link hasUnderline href="/admin/businesses">All businesses</Link>
        <PageHeader title={title} description={description}>{status}</PageHeader>
      </VStack>
      {children}
    </VStack>
  );
}

const missing = <Frame title="Business not found" description="No business has this ID. Check the link, or search by name in Businesses." />;
const label = { width: "min(200px, 40%)" };

async function Profile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!businessId(id)) return missing;
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_admin_business_detail", { p_business: id });
  if (error) return <Frame title="Business record"><LoadError title="This record did not load. Refresh the page to try again." /></Frame>;
  if (!data) return missing;
  const b = data as BusinessDetail;
  const { profile, review, subscription: plan } = b;
  return (
    <Frame
      title={b.name}
      description={`Registered ${dateLabel(b.created_at)}. As of ${timeLabel(b.as_of)} IST.`}
      status={<Badge variant={b.active ? "success" : "neutral"} label={b.active ? "Active" : "Inactive"} />}
    >
      <PageSection title="Who they are">
        <MetadataList label={label}>
          {profile ? (
            <>
              <MetadataListItem label="Legal name">{profile.legal_name}</MetadataListItem>
              <MetadataListItem label="Contact email"><Link href={`mailto:${profile.contact_email}`}>{profile.contact_email}</Link></MetadataListItem>
              <MetadataListItem label="Contact phone">{profile.contact_phone || "Not given"}</MetadataListItem>
              <MetadataListItem label="Address">{profile.address || "Not given"}</MetadataListItem>
              <MetadataListItem label="GSTIN">{profile.gstin ? <Detail note="Format checked only. It has not been verified with GST records.">{profile.gstin}</Detail> : "Not given"}</MetadataListItem>
              <MetadataListItem label="Details saved">{timeLabel(profile.updated_at)}</MetadataListItem>
            </>
          ) : <MetadataListItem label="Business details">Not submitted. The owner adds them on their Subscription page.</MetadataListItem>}
          <MetadataListItem label="Owner sign-in emails">{b.owner_contacts.length ? <VStack>{b.owner_contacts.map((email) => <Text key={email}>{email}</Text>)}</VStack> : "No active owner"}</MetadataListItem>
          <MetadataListItem label="Business ID">{b.id}</MetadataListItem>
        </MetadataList>
      </PageSection>
      <PageSection
        title="Manual review"
        description={"A person checks the submitted details. It does not change the business’s status or plan." + (b.active ? "" : " Only active businesses can be reviewed in the Inbox.")}
        actions={b.active && profile ? <Button label={review ? "Change review in Inbox" : "Review in Inbox"} href={`/founder?business=${b.id}`} /> : undefined}
      >
        <MetadataList label={label}>
          <MetadataListItem label="Result"><Review status={profile ? (review?.status ?? "pending") : "unsubmitted"} /></MetadataListItem>
          {review && <MetadataListItem label="Saved">{timeLabel(review.updated_at)}</MetadataListItem>}
          {review && <MetadataListItem label="Note">{review.notes || "None"}</MetadataListItem>}
        </MetadataList>
      </PageSection>
      <PageSection title="How they are doing" description={"Staff and customers are shown as totals only." + (b.active ? "" : " Memberships are not counted while a business is inactive.")}>
        <Grid columns={{ minWidth: 140, max: 3 }} gap={4}>
          {([["Outlets", b.outlet_count], ["Active staff", b.staff_count], ["Loyalty memberships", b.loyalty_customers]] as const).map(([name, value]) => (
            <VStack key={name} gap={1}><Text color="secondary">{name}</Text><Text type="display-3" hasTabularNumbers>{formatCount(value)}</Text></VStack>
          ))}
        </Grid>
        {b.outlets.length > 0 && (
          <MetadataList label={label}>
            <MetadataListItem label="Outlet names">
              <VStack gap={1}>{b.outlets.map((o) => <HStack key={o.id} gap={2} vAlign="center"><Text>{o.name}</Text>{!o.active && <Badge label="Inactive" />}</HStack>)}</VStack>
            </MetadataListItem>
          </MetadataList>
        )}
        {b.outlet_count > b.outlets.length && <Text as="p" color="secondary">The first {b.outlets.length} outlets are listed.</Text>}
      </PageSection>
      <PageSection title="Billing rehearsal" description="Simulation only. No payment is taken, and real payments are not connected.">
        <MetadataList label={label}>
          <MetadataListItem label="Local simulation">{b.simulation_enabled ? "On" : "Off"}</MetadataListItem>
          {plan ? (
            <>
              <MetadataListItem label="Simulated plan">{plan.plan_name}, {words(plan.status).toLowerCase()}</MetadataListItem>
              <MetadataListItem label="Illustrative monthly price">{moneyLabel(plan.amount_paise)}</MetadataListItem>
              <MetadataListItem label="Period started">{dateLabel(plan.started_at)}</MetadataListItem>
              <MetadataListItem label={plan.status === "expired" ? "Period ended" : "Period ends"}>{dateLabel(plan.current_period_end)}</MetadataListItem>
            </>
          ) : <MetadataListItem label="Simulated plan">None</MetadataListItem>}
        </MetadataList>
        {b.purchases.length > 0 && <PurchaseTable rows={b.purchases} />}
        {b.purchases.length === 25 && <Text as="p" color="secondary">The latest 25 are listed.</Text>}
      </PageSection>
      <PageSection title="Access and activity" description="The latest 25 entries. Each time a founder opens this record, it is added here.">
        <ActivityList activity={b.activity} empty="Nothing recorded before this visit." />
      </PageSection>
    </Frame>
  );
}

export default function BusinessProfile({ params }: { params: Promise<{ id: string }> }) {
  return <Page width="record"><Suspense fallback={<Spinner label="Loading business record" />}><Profile params={params} /></Suspense></Page>;
}
