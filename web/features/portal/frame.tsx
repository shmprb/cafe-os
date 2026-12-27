"use client";

import { Suspense, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Gift, House, ReceiptText, UserRound } from "lucide-react";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Icon } from "@astryxdesign/core/Icon";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { Dome } from "@/components/layout/brand";
import { Page } from "@/components/layout/page";
import { pages, pathTo, restaurantFor, type Restaurant } from "./pages";

const icons = { home: House, rewards: Gift, history: ReceiptText, account: UserRound } as const;

/** Links keep the restaurant the address asks for. */
function Links({ restaurant }: { restaurant?: string | null }) {
  const pathname = usePathname();
  return (Object.keys(icons) as (keyof typeof icons)[]).map((view) => (
    <TopNavItem key={view} label={pages[view].title} icon={<Icon icon={icons[view]} color="inherit" />} href={pathTo(view, restaurant)} isSelected={pathname === pages[view].path} />
  ));
}
const Brand = ({ restaurant }: { restaurant?: string | null }) => <TopNavHeading logo={<Dome />} heading="Maître" headingHref={pathTo("home", restaurant)} />;
const LinksHere = () => <Links restaurant={useSearchParams().get("c")} />;
const BrandHere = () => <Brand restaurant={useSearchParams().get("c")} />;

/** The customer's side of the product: one bar, then the page. Navigation moves into a menu on a phone. */
export function PortalFrame({ controls, children }: { controls?: ReactNode; children: ReactNode }) {
  return (
    <AppShell
      height="auto"
      variant="surface"
      topNav={
        <TopNav
          label="Customer portal"
          heading={<Suspense fallback={<Brand />}><BrandHere /></Suspense>}
          startContent={<Suspense fallback={<Links />}><LinksHere /></Suspense>}
          endContent={controls}
        />
      }
    >
      <Layout height="auto" padding={4} content={<LayoutContent isScrollable={false}><Page width="record">{children}</Page></LayoutContent>} />
    </AppShell>
  );
}

/** Whether the address is one of the customer's pages. Anything else under /my, such as a table's menu, brings its own frame. */
export function useIsPortalPage() {
  const pathname = usePathname();
  return Object.values(pages).some(({ path }) => path === pathname);
}

/** Holds the frame above the pages, so it stays in place while the customer moves between them. */
export function CustomerFrame({ controls, children }: { controls: ReactNode; children: ReactNode }) {
  return useIsPortalPage() ? <PortalFrame controls={controls}>{children}</PortalFrame> : children;
}

export function RestaurantPicker({ links }: { links: Restaurant[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const restaurant = restaurantFor(links, useSearchParams().get("c"));
  if (!restaurant || links.length < 2 || pathname === pages.link.path) return null;
  return (
    <Selector
      label="Restaurant"
      isLabelHidden
      width="min(11rem, 40vw)"
      value={restaurant.id}
      options={links.map((link) => ({ value: link.id, label: link.name }))}
      onChange={(id) => id && router.replace(`${pathname}?c=${encodeURIComponent(id)}`)}
    />
  );
}
