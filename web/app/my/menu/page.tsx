import { Suspense } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { PageHeader, PageSection } from "@/components/layout/page";
import { money, pointsText } from "@/components/loyalty/format";
import { Notice } from "@/components/loyalty/ui";
import { TableFrame } from "@/features/orders/table-order";
import { JoinCafe } from "@/features/portal/join-cafe";
import { pathTo } from "@/features/portal/pages";
import type { Balance, MenuItem } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { visitor } from "@/lib/supabase/who";
import { loadWorkspace } from "@/lib/workspace";

export const metadata = { title: "Menu and loyalty points" };
type Query = Promise<{ c?: string | string[] }>;
type Menu = { name: string; photo: string | null; menu: MenuItem[] };

async function CafeMenu({ query }: { query: Query }) {
  const { c } = await query;
  if (typeof c !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(c)) {
    return <TableFrame><Notice>Scan the café QR code again to open the menu.</Notice></TableFrame>;
  }
  const id = c.toLowerCase();
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_scan_menu", { c: id });
  if (error) return <TableFrame><Notice>Refresh the page to try loading the menu again.</Notice></TableFrame>;
  if (!data) return <TableFrame><Notice>This café menu is unavailable. Ask staff for the current QR code.</Notice></TableFrame>;

  const { name, photo, menu } = data as Menu;
  const signedIn = await visitor(db);
  const workspace = signedIn ? await loadWorkspace() : null;
  const linked = workspace?.links.some((link) => link.id === id);
  const portal = linked ? await db.rpc("cafe_portal", { c: id }) : null;
  const balance = portal?.data?.customer as Balance | undefined;
  const login = "/auth/login?next=" + encodeURIComponent("/my/menu?c=" + id);
  const pointsHref = !signedIn ? login : linked ? pathTo("home", id) : "/my/menu?c=" + id;
  return <TableFrame pointsHref={pointsHref}>
    <VStack gap={5} maxWidth={720}>
      <PageHeader title={name} />
      <Card padding={4}>
        <VStack gap={2}>
          <Text weight="semibold">Your loyalty points</Text>
          {balance ? <>
            <Text type="display-3">{pointsText(balance.available)}</Text>
            {balance.pending > 0 && <Text color="secondary">{pointsText(balance.pending)} pending</Text>}
            <Button label="View rewards" href={pathTo("rewards", id)} />
          </> : linked ? <Notice>Refresh the page to check your balance again.</Notice>
            : workspace ? <JoinCafe cafe={id} name={name} email={workspace.email} />
            : <Button label="Sign in or join by email" href={login} />}
        </VStack>
      </Card>
      <PageSection title="Menu">
        {photo && (
          // The café uploads a compressed JPEG, already sized for the menu.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`data:image/jpeg;base64,${photo}`} alt={`Menu at ${name}`} style={{ width: "100%", height: "auto" }} />
        )}
        {!photo && !menu.length && <Notice>Ask staff for the current menu.</Notice>}
        {menu.length > 0 && <VStack gap={3}>
          {menu.map((item) => <HStack key={item.id} gap={3} hAlign="between">
            <VStack gap={0.5}>
              <Text weight="semibold">{item.name}</Text>
              <Text color="secondary">{[item.category, item.description].filter(Boolean).join(' · ')}</Text>
            </VStack>
            <Text weight="semibold">{money(item.price)}</Text>
          </HStack>)}
        </VStack>}
      </PageSection>
    </VStack>
  </TableFrame>;
}

export default function Page({ searchParams }: { searchParams: Query }) {
  return <Suspense fallback={<TableFrame><Spinner label="Loading the menu" /></TableFrame>}>
    <CafeMenu query={searchParams} />
  </Suspense>;
}
