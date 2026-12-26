"use client";

import { usePathname } from "next/navigation";
import { Activity, ClipboardList, ContactRound, Gift, LayoutDashboard, LifeBuoy, Megaphone, QrCode, ReceiptText, Settings, ShoppingBag, Store, Users, Utensils, WalletCards } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Section } from "@astryxdesign/core/Section";
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { MediaTheme } from "@astryxdesign/core/theme";
import { Dome } from "./brand";
import { SignOut } from "./sign-out";
import s from "./frame.module.css";

const overview = { href: "/protected/owner", title: "Overview", icon: LayoutDashboard };
const checkout = { href: "/protected/checkout", title: "Checkout", icon: ShoppingBag };
const orders = { href: "/protected/orders", title: "Orders", icon: ClipboardList };
const transactions = { href: "/protected/transactions", title: "Transactions", icon: ReceiptText };
const groups = [
  ["Customers", [
    { href: "/protected/owner/customers", title: "Customers", icon: ContactRound },
    { href: "/protected/owner/rewards", title: "Rewards", icon: Gift },
    { href: "/protected/owner/marketing", title: "Marketing", icon: Megaphone },
  ]],
  ["Restaurant", [
    { href: "/protected/owner/menu", title: "Menu", icon: Utensils },
    { href: "/protected/owner/tables", title: "Tables & QR", icon: QrCode },
    { href: "/protected/owner/outlets", title: "Outlets", icon: Store },
    { href: "/protected/owner/team", title: "Team", icon: Users },
  ]],
  ["Records", [
    { href: "/protected/owner/recovery", title: "Recovery", icon: LifeBuoy },
    { href: "/protected/owner/activity", title: "Activity", icon: Activity },
    { href: "/protected/owner/subscription", title: "Subscription", icon: WalletCards },
    { href: "/protected/owner/settings", title: "Settings", icon: Settings },
  ]],
] as const;
type NavItem = { href: string; title: string; icon: typeof Settings };

/** The frame around every workspace screen. It leaves the width to each screen's `Page`. */
export function WorkspaceShell({ name, role, email, phone, children }: { name: string; role: "owner" | "staff"; email: string; phone: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const owner = role === "owner";
  const today: NavItem[] = owner ? [overview, checkout, orders, transactions] : [checkout, orders, { ...transactions, title: "My transactions" }];

  const isCurrent = (href: string) => pathname === href || (href !== overview.href && pathname.startsWith(href + "/"));

  function navItem({ href, title, icon }: NavItem) {
    return <SideNavItem key={href} label={title} icon={icon} href={href} isSelected={isCurrent(href)} />;
  }

  return (
    <div className={s.frame}>
      <AppShell
        height="auto"
        mobileNav={{ defaultIsMobile: phone }}
        sideNav={
          <MediaTheme mode="dark"><SideNav
            header={<SideNavHeading icon={<Dome />} heading="Maître" subheading={name} headingHref={today[0].href} />}
            footer={
              <SideNavSection title={owner ? "Signed in as owner" : "Signed in as staff"} subtitle={email}>
                <SignOut nav />
              </SideNavSection>
            }
          >
            <SideNavSection title="Today" isHeaderHidden>{today.map(navItem)}</SideNavSection>
            {owner && groups.map(([title, items]) => <SideNavSection key={title} title={title}>{items.map(navItem)}</SideNavSection>)}
          </SideNav></MediaTheme>
        }
      >
        <Section variant="transparent" padding={6}>{children}</Section>
      </AppShell>
      {/* On a phone the daily screens stay one tap away. */}
      <MediaTheme mode="dark">
        <nav className={s.bar} aria-label="Daily screens">
          {today.map(({ href, title, icon: Icon }) => (
            <Link key={href} href={href} aria-current={isCurrent(href) ? "page" : undefined}><Icon size={20} aria-hidden="true" />{title.replace("My t", "T")}</Link>
          ))}
        </nav>
      </MediaTheme>
    </div>
  );
}
