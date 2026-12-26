"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ChevronRight, ClipboardList, Ellipsis, Gift, LayoutDashboard, LifeBuoy, QrCode, ReceiptText, Settings, ShoppingBag, Store, Users, ContactRound, Utensils } from "lucide-react";
import { useState } from "react";
import { Megaphone } from "lucide-react";
import { Brand } from "./brand";
import { SignOut } from "./sign-out";
import "./workspace.css";

const overview = { href: "/protected/owner", title: "Overview", icon: LayoutDashboard };
const checkout = { href: "/protected/checkout", title: "Checkout", icon: ShoppingBag };
const orders = { href: "/protected/orders", title: "Orders", icon: ClipboardList };
const transactions = { href: "/protected/transactions", title: "Transactions", icon: ReceiptText };
const customers = { href: "/protected/owner/customers", title: "Customers", icon: ContactRound };
const rewards = { href: "/protected/owner/rewards", title: "Rewards", icon: Gift };
const menu = { href: "/protected/owner/menu", title: "Menu", icon: Utensils };
const tables = { href: "/protected/owner/tables", title: "Tables & QR", icon: QrCode };
const management = [
  { href: "/protected/owner/marketing", title: "Marketing", icon: Megaphone },
  { href: "/protected/owner/team", title: "Team", icon: Users },
  { href: "/protected/owner/outlets", title: "Outlets", icon: Store },
  menu,
  tables,
  { href: "/protected/owner/activity", title: "Activity", icon: Activity },
  { href: "/protected/owner/recovery", title: "Recovery", icon: LifeBuoy },
  { href: "/protected/owner/subscription", title: "Subscription", icon: ReceiptText },
  { href: "/protected/owner/settings", title: "Settings", icon: Settings },
];
type NavItem = typeof overview;

export function WorkspaceShell({ name, role, email, children }: { name: string; role: "owner" | "staff"; email: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const [morePath, setMorePath] = useState<string | null>(null);
  const moreOpen = morePath === pathname;
  const owner = role === "owner";
  const home = owner ? overview.href : checkout.href;
  const transactionLink = owner ? transactions : { ...transactions, title: "My transactions" };
  const upper = owner ? [overview, checkout, orders, transactionLink, customers, rewards] : [checkout, orders, transactionLink];
  const mobileMain = owner ? [overview, checkout, orders] : upper;
  const mobileMore = owner ? [transactionLink, customers, rewards, ...management] : [];
  const current = [...upper, ...management].find(isCurrent);
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  function isCurrent(item: NavItem) {
    return pathname === item.href || (item.href !== overview.href && pathname.startsWith(item.href + "/"));
  }

  function navItem(item: NavItem) {
    return (
      <Link className="shell-nav-link" aria-current={isCurrent(item) ? "page" : undefined} href={item.href} key={item.href} onClick={() => setMorePath(null)}>
        <item.icon size={18} strokeWidth={1.85} aria-hidden="true" />
        <span>{item.title}</span>
      </Link>
    );
  }

  return (
    <div className="shell">
      <a className="shell-skip" href="#workspace-main">Skip to content</a>
      <aside className="shell-sidebar">
        <Link className="shell-brand" href={home}><Brand /></Link>
        <div className="shell-cafe">
          <span className="shell-initials" aria-hidden="true">{initials}</span>
          <span><strong>{name}</strong><small>{owner ? "Owner workspace" : "Staff workspace"}</small></span>
        </div>
        <nav className="shell-nav" aria-label="Workspace">
          {upper.map(navItem)}
          {owner && <><div className="shell-nav-label">Manage</div>{management.map(navItem)}</>}
        </nav>
        <div className="shell-account">
          <span className="shell-account-email" title={email}>{email}</span>
          <SignOut className="shell-signout" />
        </div>
      </aside>
      <div className="shell-content">
        <header className="shell-top">
          <div className="shell-crumb"><span>{name}</span><ChevronRight size={15} aria-hidden="true" /><strong>{current?.title ?? "Workspace"}</strong></div>
          <Link className="shell-mobile-brand" href={home}><Brand /></Link>
          <span className="shell-top-cafe"><Store size={15} aria-hidden="true" /> {name}</span>
        </header>
        <main id="workspace-main" tabIndex={-1} className="shell-main">{children}</main>
      </div>
      <div className="shell-mobile">
        {moreOpen && (
          <div id="shell-more" className="shell-more">
            {mobileMore.map(navItem)}
            <SignOut className="shell-signout" />
          </div>
        )}
        <nav className="shell-bottom" aria-label="Workspace mobile">
          {mobileMain.map(navItem)}
          <button type="button" className="shell-nav-link" aria-expanded={moreOpen} aria-controls={moreOpen ? "shell-more" : undefined} onClick={() => setMorePath(moreOpen ? null : pathname)}>
            <Ellipsis size={20} aria-hidden="true" /><span>{owner ? "More" : "Account"}</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
