import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { loadOwner } from "@/features/owner/access";
import { MenuPanel } from "@/features/menu/menu-panel";
import type { MenuItem } from "@/lib/api";

export const metadata = { title: "Menu" };

async function MenuSettings() {
  const { cafe } = await loadOwner();
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_menu", { c: cafe.id });
  if (error || !data) return <p className="notice notice-error" role="alert">Could not load the menu. Refresh to try again.</p>;
  return <MenuPanel cafe={cafe.id} items={data as MenuItem[]} />;
}

export default function Page() {
  return (
    <>
      <header className="page-head"><div><h1 className="page-title">Menu</h1><p className="page-subtitle">Manage the items customers can order from their table or staff can add for them.</p></div></header>
      <Suspense fallback={<p className="loading" role="status">Loading menu…</p>}><MenuSettings /></Suspense>
    </>
  );
}
