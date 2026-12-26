"use client";

import type { ReactNode } from "react";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { TopNav, TopNavHeading } from "@astryxdesign/core/TopNav";
import { Dome } from "@/components/layout/brand";

/** The customer's side of the product: one bar, then the page. Navigation moves into a menu on a phone. */
export function PortalFrame({ home = "/my", navigation, controls, children }: { home?: string; navigation?: ReactNode; controls?: ReactNode; children: ReactNode }) {
  return (
    <AppShell
      height="auto"
      variant="surface"
      topNav={<TopNav label="Customer portal" heading={<TopNavHeading logo={<Dome />} heading="Maître" headingHref={home} />} startContent={navigation} endContent={controls} />}
    >
      <Layout height="auto" contentWidth={1040} padding={4} content={<LayoutContent isScrollable={false}>{children}</LayoutContent>} />
    </AppShell>
  );
}
