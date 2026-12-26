import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CircleDollarSign,
  ClipboardCheck,
  Store,
  UsersRound,
  Inbox,
  ShieldAlert,
} from "lucide-react";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { ActivityList, AdminError, Badge, dateLabel, formatCount, timeLabel } from "@/features/admin/ui";
import { overviewDays } from "@/lib/validation/admin";
import type { Overview } from "@/features/admin/types";

type Query = { searchParams: Promise<{ days?: string | string[] }> };
async function Dashboard({ searchParams }: Query) {
  const days = overviewDays((await searchParams).days);
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_admin_overview", { p_days: days });
  if (error || !data)
    return (
      <main className="admin-content">
        <h1>Overview</h1>
        <AdminError />
      </main>
    );
  const d = data as Overview;
  const cards = [
    {
      label: "Registered businesses",
      value: formatCount(d.businesses),
      note: `${formatCount(d.active_businesses)} active · ${formatCount(d.inactive_businesses)} inactive`,
      Icon: Building2,
      href: "/admin/businesses",
    },
    { label: "Active outlets", value: formatCount(d.outlets), note: "At active businesses", Icon: Store },
    {
      label: "Loyalty memberships",
      value: formatCount(d.loyalty_customers),
      note: "Linked memberships at active cafés",
      Icon: UsersRound,
    },
    {
      label: "Pending reviews",
      value: formatCount(d.pending_reviews),
      note: "Submitted business profiles",
      Icon: ClipboardCheck,
      href: "/admin/businesses?review=pending",
    },
  ];
  return (
    <main className="admin-content">
      <header className="admin-page-heading">
        <div>
          <h1>Overview</h1>
          <p>Current totals across all registered cafés.</p>
        </div>
        <div className="admin-snapshot">
          <Badge tone="good">Database snapshot</Badge>
          <span>{timeLabel(d.as_of)} IST</span>
        </div>
      </header>
      <div className="admin-kpis">
        {cards.map(({ label, value, note, Icon, href }) => (
          <section className="admin-card admin-kpi" key={label}>
            <div className="admin-kpi-top">
              <span>{label}</span>
              <span className="admin-metric-icon">
                <Icon size={19} aria-hidden="true" />
              </span>
            </div>
            <strong>{value}</strong>
            <p>{note}</p>
            {href && (
              <Link href={href} prefetch={false}>
                View records <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}
          </section>
        ))}
      </div>
      <div className="admin-dashboard-grid">
        <section className="admin-card admin-business-status">
          <div className="admin-card-head">
            <h2>Business access</h2>
            <Badge>Current status</Badge>
          </div>
          <div className="admin-status-value">
            <strong>{formatCount(d.businesses)}</strong>
            <span>registered businesses</span>
          </div>
          <div className="admin-status-bar" aria-hidden="true">
            <div style={{ width: `${d.businesses ? (100 * d.active_businesses) / d.businesses : 0}%` }} />
          </div>
          <div className="admin-status-legend">
            <span>
              <i className="admin-active-swatch" />
              Active <strong>{formatCount(d.active_businesses)}</strong>
            </span>
            <span>
              <i />
              Inactive <strong>{formatCount(d.inactive_businesses)}</strong>
            </span>
          </div>
          <p className="admin-muted">Business status is independent of manual review and simulated plans.</p>
        </section>
        <section className="admin-card">
          <div className="admin-card-head">
            <h2>Subscriptions & revenue</h2>
            <CircleDollarSign size={20} aria-hidden="true" />
          </div>
          <div className="admin-revenue">
            <div>
              <span>Real recurring revenue</span>
              <strong>Not connected</strong>
            </div>
            <Badge tone="warning">Simulated billing only</Badge>
          </div>
          <div className="admin-mini-metric">
            <span>Active simulated plans</span>
            <strong>{formatCount(d.simulated_plans)}</strong>
          </div>
          <p className="admin-muted">
            These figures cover simulated subscriptions only. No money has been collected through this service.
          </p>
        </section>
      </div>
      <section className="admin-card">
        <div className="admin-card-head">
          <h2>New businesses</h2>
          <nav className="admin-period" aria-label="Reporting period">
            {[7, 30, 90].map((n) => (
              <Link
                key={n}
                prefetch={false}
                href={"/admin?days=" + n}
                aria-current={n === days ? "true" : undefined}
              >
                {n} days
              </Link>
            ))}
          </nav>
        </div>
        <div className="admin-status-value">
          <strong>{formatCount(d.registrations)}</strong>
          <span>registered since {dateLabel(d.period_start)} IST, including today</span>
        </div>
        <p className="admin-muted">
          {formatCount(d.previous_registrations)} in the preceding {days} days. The selected period also filters
          recent activity.
        </p>
      </section>
      <div className="admin-dashboard-grid">
        <section className="admin-card admin-activity-section">
          <div className="admin-card-head">
            <h2>Recent activity</h2>
            <Link className="admin-text-link" prefetch={false} href="/founder">
              Open CRM <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <ActivityList activity={d.activity} />
        </section>
        <section className="admin-card">
          <div className="admin-card-head">
            <h2>Needs attention</h2>
            <Inbox size={20} aria-hidden="true" />
          </div>
          <Link className="admin-attention" href="/founder" prefetch={false}>
            <span>
              <strong>{formatCount(d.open_enquiries)}</strong> open enquiries
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
          <Link className="admin-attention" href="/admin/businesses?review=pending" prefetch={false}>
            <span>
              <strong>{formatCount(d.pending_reviews)}</strong> profiles to review
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
          <div className="admin-unavailable">
            <ShieldAlert size={19} aria-hidden="true" />
            <span>Hosted health monitoring is not connected.</span>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function AdminPage(props: Query) {
  return (
    <Suspense
      fallback={
        <p className="loading" role="status">
          Loading overview.
        </p>
      }
    >
      <Dashboard {...props} />
    </Suspense>
  );
}
