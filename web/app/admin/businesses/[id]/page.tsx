import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, ArrowUpRight } from "lucide-react";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { businessId } from "@/lib/validation/admin";
import {
  ActivityList,
  AdminError,
  Badge,
  dateLabel,
  timeLabel,
  formatCount,
  moneyLabel,
  reviewLabel,
} from "@/features/admin/ui";
import type { BusinessDetail } from "@/features/admin/types";

export const metadata = { title: "Business profile" };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="admin-field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

async function Profile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!businessId(id))
    return (
      <main className="admin-content">
        <Link className="admin-text-link" href="/admin/businesses">
          Back to businesses
        </Link>
        <h1>Business not found</h1>
      </main>
    );
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_admin_business_detail", { p_business: id });
  if (error || !data)
    return (
      <main className="admin-content">
        <Link className="admin-text-link" href="/admin/businesses">
          Back to businesses
        </Link>
        <h1>{error ? "Business profile" : "Business not found"}</h1>
        {error && <AdminError />}
      </main>
    );
  const b = data as BusinessDetail;
  const profile = b.profile;
  const review = profile ? (b.review?.status ?? "pending") : "unsubmitted";
  return (
    <main className="admin-content">
      <Link className="admin-back" href="/admin/businesses" prefetch={false}>
        <ArrowLeft size={17} aria-hidden="true" /> Businesses
      </Link>
      <header className="admin-page-heading">
        <div className="admin-profile-heading">
          <span className="admin-profile-icon">
            <Building2 size={26} aria-hidden="true" />
          </span>
          <div>
            <h1>{b.name}</h1>
            <p>
              Registered {dateLabel(b.created_at)} · Updated view {timeLabel(b.as_of)} IST
            </p>
          </div>
        </div>
        <Badge tone={b.active ? "good" : "neutral"}>{b.active ? "Active" : "Inactive"}</Badge>
      </header>
      <div className="admin-profile-kpis">
        <section className="admin-card">
          <span>Outlets</span>
          <strong>{formatCount(b.outlet_count)}</strong>
        </section>
        <section className="admin-card">
          <span>Active staff</span>
          <strong>{formatCount(b.staff_count)}</strong>
        </section>
        <section className="admin-card">
          <span>Active loyalty memberships</span>
          <strong>{formatCount(b.loyalty_customers)}</strong>
        </section>
      </div>
      <div className="admin-detail-grid">
        <section className="admin-card">
          <div className="admin-card-head">
            <h2>Business details</h2>
            <Badge tone={review === "reviewed" ? "good" : "neutral"}>{reviewLabel(review)}</Badge>
          </div>
          <dl className="admin-fields">
            <Field label="Business ID">
              <span className="admin-id">{b.id}</span>
            </Field>
            <Field label="Trading name">{b.name}</Field>
            <Field label="Legal name">{profile?.legal_name || "Not submitted"}</Field>
            <Field label="Contact email">{profile?.contact_email || "Not submitted"}</Field>
            <Field label="Contact phone">{profile?.contact_phone || "Not submitted"}</Field>
            <Field label="Registered address">{profile?.address || "Not submitted"}</Field>
            <Field label="GSTIN">
              {profile?.gstin ? (
                <>
                  {profile.gstin}
                  <small>Format checked only. Government verification is unavailable.</small>
                </>
              ) : (
                "Not supplied"
              )}
            </Field>
            <Field label="Authorized owner contacts">
              {b.owner_contacts.length ? b.owner_contacts.join(", ") : "None recorded"}
            </Field>
            <Field label="Manual review note">{b.review?.notes || "No review note"}</Field>
          </dl>
          {b.active && profile && (
            <Link className="admin-text-link" href="/founder" prefetch={false}>
              Manage manual review in Founder CRM <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          )}
        </section>
        <section className="admin-card">
          <div className="admin-card-head">
            <h2>Subscription</h2>
            <Badge tone="warning">Simulation only</Badge>
          </div>
          <dl className="admin-fields">
            <Field label="Local simulation">{b.simulation_enabled ? "Enabled" : "Off"}</Field>
            <Field label="Current plan">{b.subscription?.plan_name || "No simulated plan"}</Field>
            <Field label="Plan status">{b.subscription?.status || "Not started"}</Field>
            <Field label="Illustrative monthly price">
              {b.subscription ? moneyLabel(b.subscription.amount_paise) : "—"}
            </Field>
            <Field label="Period ends">
              {b.subscription ? dateLabel(b.subscription.current_period_end) : "—"}
            </Field>
            <Field label="Real payment status">Not connected</Field>
          </dl>
          <p className="admin-muted">Purchase history shows up to 25 simulated transactions.</p>
          <h3 className="admin-subheading">Recent simulated purchases</h3>
          {b.purchases.length ? (
            <ul className="admin-simple-list">
              {b.purchases.map((p) => (
                <li key={p.id}>
                  <span>
                    {p.plan_name}
                    <small>{dateLabel(p.created_at)} · Simulated</small>
                  </span>
                  <strong>{moneyLabel(p.amount_paise)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="admin-muted">No simulated purchases.</p>
          )}
        </section>
        <section className="admin-card">
          <div className="admin-card-head">
            <h2>Outlets & team</h2>
            <Badge>{formatCount(b.outlet_count)} outlets</Badge>
          </div>
          {b.outlets.length ? (
            <ul className="admin-simple-list">
              {b.outlets.map((o) => (
                <li key={o.id}>
                  <span>{o.name}</span>
                  <Badge tone={o.active ? "good" : "neutral"}>{o.active ? "Active" : "Inactive"}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="admin-muted">No outlet records.</p>
          )}
          {b.outlet_count > b.outlets.length && <p className="admin-muted">Showing the first 50 outlets.</p>}
          <p className="admin-muted">
            {formatCount(b.staff_count)} active staff memberships. Only totals are shown for staff and loyalty
            customers.
          </p>
        </section>
        <section className="admin-card">
          <div className="admin-card-head">
            <h2>Recent business activity</h2>
            <Badge>Latest 25</Badge>
          </div>
          <ActivityList activity={b.activity} />
        </section>
      </div>
    </main>
  );
}

export default function BusinessProfile({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <p className="loading" role="status">
          Loading business profile.
        </p>
      }
    >
      <Profile params={params} />
    </Suspense>
  );
}
