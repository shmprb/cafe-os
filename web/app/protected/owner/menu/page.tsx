import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { Page } from "@/components/layout/page";
import { loadOwner } from "@/features/owner/access";
import { FailedPage, LoadingPage } from "@/features/owner/states";
import { MenuPanel } from "@/features/menu/menu-panel";
import type { MenuItem } from "@/lib/api";

export const metadata = { title: "Menu" };

async function MenuSettings() {
  const { cafe } = await loadOwner();
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_menu", { c: cafe.id });
  if (error || !data) return <FailedPage title="Menu">The menu did not load. Refresh the page to try again.</FailedPage>;
  return <MenuPanel cafe={cafe.id} name={cafe.name} items={data as MenuItem[]} />;
}

export default function MenuPage() {
  return <Page><Suspense fallback={<LoadingPage title="Menu" label="Loading menu" />}><MenuSettings /></Suspense></Page>;
}
