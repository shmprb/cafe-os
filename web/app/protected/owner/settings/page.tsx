import { Suspense } from "react";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/Layout";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Text } from "@astryxdesign/core/Text";
import { Page, PageHeader, PageSection } from "@/components/layout/page";
import { loadOwner } from "@/features/owner/access";
import { LoadingPage } from "@/features/owner/states";

export const metadata = { title: "Settings" };

function Fact({ children, note }: { children: string; note: string }) {
  return <VStack gap={0.5}><Text>{children}</Text><Text color="secondary">{note}</Text></VStack>;
}

async function Settings() {
  const { cafe, email } = await loadOwner();
  return (
    <VStack gap={8}>
      <PageHeader title="Settings" />
      <PageSection title="Restaurant">
        <MetadataList label={{ width: 140 }}>
          <MetadataListItem label="Name">{cafe.name}</MetadataListItem>
          <MetadataListItem label="Time zone"><Fact note="Points and daily figures follow this clock.">India Standard Time</Fact></MetadataListItem>
        </MetadataList>
      </PageSection>
      <PageSection title="Sign-in" actions={<Button label="Reset password" href="/auth/forgot-password" />}>
        <MetadataList label={{ width: 140 }}>
          <MetadataListItem label="Owner email"><Fact note="Verified">{email}</Fact></MetadataListItem>
          <MetadataListItem label="Two-step sign-in"><Fact note="Every owner sign-in needs a code from your authenticator app.">On</Fact></MetadataListItem>
          <MetadataListItem label="Password"><Text color="secondary">Resetting it needs a code sent to your email and one from your authenticator app.</Text></MetadataListItem>
        </MetadataList>
      </PageSection>
    </VStack>
  );
}

export default function SettingsPage() {
  return <Page width="record"><Suspense fallback={<LoadingPage title="Settings" label="Loading settings" />}><Settings /></Suspense></Page>;
}
