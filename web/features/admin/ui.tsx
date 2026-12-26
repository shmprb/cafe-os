import { AlertCircle, ArrowUpRight, History } from "lucide-react";
import Link from "next/link";
import type { Activity } from "./types";

export const formatCount = (n: number) => new Intl.NumberFormat("en-IN").format(n);
export const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(value));
export const timeLabel = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(
    new Date(value),
  );
export const moneyLabel = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
export const reviewLabel = (status: string) =>
  ({
    unsubmitted: "Not submitted",
    pending: "Pending review",
    reviewed: "Manually reviewed",
    needs_changes: "Needs corrections",
  })[status] ?? status;
export const activityLabel = (value: string) => value.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "good" | "warning";
}) {
  return <span className={`admin-badge admin-badge-${tone}`}>{children}</span>;
}

export function AdminError({
  message = "We couldn't load these records. Refresh the page to try again.",
}: {
  message?: string;
}) {
  return (
    <div className="admin-error" role="alert">
      <AlertCircle aria-hidden="true" size={21} />
      <span>{message}</span>
    </div>
  );
}

export function ActivityList({ activity }: { activity: Activity[] }) {
  if (!activity.length) return <p className="admin-muted">No recorded activity yet.</p>;
  return (
    <ul className="admin-activity-list">
      {activity.map((item) => (
        <li key={item.id}>
          <span className="admin-activity-icon">
            <History size={17} aria-hidden="true" />
          </span>
          <div className="admin-activity-body">
            <strong>{activityLabel(item.action)}</strong>
            {item.organisation_id && item.business_name && (
              <Link prefetch={false} href={`/admin/businesses/${item.organisation_id}`}>
                {item.business_name} <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            )}
          </div>
          <time dateTime={item.occurred_at}>{timeLabel(item.occurred_at)}</time>
        </li>
      ))}
    </ul>
  );
}
