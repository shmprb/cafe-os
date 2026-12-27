import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Section } from "@astryxdesign/core/Section";
import { Spinner } from "@astryxdesign/core/Spinner";
import { VStack } from "@astryxdesign/core/Layout";
import { PageHeader } from "@/components/layout/page";
import { onPhone } from "@/components/layout/phone";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { visitor } from "@/lib/supabase/who";
import { FounderBlocked, FounderShell } from "@/features/admin/shell";
import { Inbox } from "@/features/admin/inbox";

export const metadata = { title: "Inbox", robots: { index: false, follow: false } };

async function Access() {
  const db = await createClient();
  const who = await visitor(db);
  if (!who) redirect("/sign-in?next=%2Ffounder");
  const { data, error } = await db.rpc("cafe_founder_crm");
  if (error?.message === "MFA_REQUIRED") redirect("/sign-in?next=%2Ffounder");
  if (error || !data) return <FounderBlocked denied={!error || error.code === "42501"} />;
  return <FounderShell email={who.email} phone={await onPhone()} fill><Inbox initial={data} /></FounderShell>;
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <FounderShell fill>
          <Section variant="transparent" padding={6}><VStack gap={6}><PageHeader title="Inbox" /><Spinner label="Loading enquiries and reviews" /></VStack></Section>
        </FounderShell>
      }
    >
      <Access />
    </Suspense>
  );
}
