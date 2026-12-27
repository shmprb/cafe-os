import { Suspense } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { Page, PageHeader } from "@/components/layout/page";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { directoryFilters, directoryHref } from "@/lib/validation/admin";
import { DirectoryFilters } from "@/features/admin/directory-filters";
import { RowKeys } from "@/features/admin/row-keys";
import { BusinessTable, DirectoryPages } from "@/features/admin/tables";
import { LoadError, countOf, timeLabel } from "@/features/admin/ui";
import type { BusinessDirectory } from "@/features/admin/types";

export const metadata = { title: "Businesses" };
type Query = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Results({ searchParams }: Query) {
  const [query, db] = await Promise.all([searchParams, createClient()]);
  const filters = directoryFilters(query);
  const { data, error } = await db.rpc("cafe_admin_business_list", filters);
  const directory = data as BusinessDirectory | null;
  if (error || !directory) return <LoadError title="The directory did not load. Refresh the page to try again." />;
  const { p_before_at: at, p_before_id: id } = filters;
  const older = Boolean(at);
  const first = directoryHref(filters);
  if (!directory.items.length) return (
    <EmptyState
      headingLevel={2}
      title="No matching businesses"
      description={older ? "There are no older registrations." : "Check the spelling, or clear a filter. An ID must be complete to match."}
      actions={<Button label={older ? "Back to the newest" : "Show all businesses"} href={older ? first : "/admin/businesses"} />}
    />
  );
  return (
    <VStack gap={4}>
      <Text as="p" color="secondary">{countOf(directory.items.length, "business", "businesses")} on this page, newest registration first. As of {timeLabel(directory.as_of)} IST.</Text>
      <BusinessTable rows={directory.items} />
      {(older || directory.next) && (
        <HStack hAlign="end">
          <DirectoryPages older={older} first={first} current={at && id ? directoryHref(filters, { at, id }) : first} next={directory.next ? directoryHref(filters, directory.next) : undefined} />
        </HStack>
      )}
    </VStack>
  );
}

export default function BusinessDirectoryPage(props: Query) {
  return (
    <Page>
      <VStack gap={8}>
        <PageHeader title="Businesses" />
        <RowKeys gap={6}>
          <Suspense><DirectoryFilters /></Suspense>
          <Suspense fallback={<Spinner label="Loading businesses" />}><Results {...props} /></Suspense>
        </RowKeys>
      </VStack>
    </Page>
  );
}
