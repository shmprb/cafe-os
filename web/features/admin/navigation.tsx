"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Inbox, LayoutDashboard } from "lucide-react";
import { SideNavItem } from "@astryxdesign/core/SideNav";

const links = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/businesses", label: "Businesses", icon: Building2 },
  { href: "/founder", label: "Inbox", icon: Inbox },
];

/** Private pages are requested only when a founder opens them, because opening some of them is recorded. */
export function PrivateLink(props: React.ComponentProps<typeof Link>) {
  return <Link {...props} {...{ to: undefined }} prefetch={false} />;
}

export function NavItems({ path }: { path?: string }) {
  return links.map(({ href, label, icon }) => (
    <SideNavItem key={href} label={label} icon={icon} href={href} isSelected={path === href || (href !== "/admin" && path?.startsWith(href + "/"))} />
  ));
}

export function CurrentNavItems() {
  return <NavItems path={usePathname()} />;
}
