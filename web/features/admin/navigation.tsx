"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Building2, Inbox, LayoutDashboard, ShieldCheck } from "lucide-react";

const links = [
  { href: "/admin", label: "Overview", Icon: LayoutDashboard },
  { href: "/admin/businesses", label: "Businesses", Icon: Building2 },
  { href: "/founder", label: "Founder CRM", Icon: Inbox },
];

export function AdminNavigation() {
  const path = usePathname();
  return (
    <aside className="admin-sidebar">
      <Link href="/admin" prefetch={false} className="admin-brand">
        <span className="admin-brand-mark">
          <ShieldCheck aria-hidden="true" size={24} />
        </span>
        <span>
          Motherboard<small>Super Admin</small>
        </span>
      </Link>
      <nav aria-label="Admin navigation" className="admin-nav">
        {links.map(({ href, label, Icon }) => {
          const active = href === "/admin" ? path === href : path === href || path.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={active ? "admin-nav-link active" : "admin-nav-link"}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
              {href === "/founder" && <ArrowUpRight size={14} aria-hidden="true" />}
            </Link>
          );
        })}
      </nav>
      <div className="admin-sidebar-foot">
        <span className="admin-status-dot" /> Super Admin
      </div>
    </aside>
  );
}
