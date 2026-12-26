import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import type { Activity } from "./types";

const timeZone = "Asia/Kolkata";
export const formatCount = (n: number) => new Intl.NumberFormat("en-IN").format(n);
export const countOf = (n: number, one: string, many = one + "s") => `${formatCount(n)} ${n === 1 ? one : many}`;
export const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone }).format(new Date(value));
export const shortDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone }).format(new Date(value));
export const timeLabel = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value));
export const moneyLabel = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", trailingZeroDisplay: "stripIfInteger" }).format(paise / 100);
export const words = (value: string) => value.replace(/[_-]/g, " ").replace(/^./, (c) => c.toUpperCase());

const reviews = {
  unsubmitted: ["Not submitted", "neutral"],
  pending: ["To review", "warning"],
  reviewed: ["Manually reviewed", "success"],
  needs_changes: ["Needs corrections", "error"],
} as const;

export function Review({ status }: { status: string }) {
  const [label, variant] = reviews[status as keyof typeof reviews] ?? [words(status), "neutral"];
  return <Badge variant={variant} label={label} />;
}

const actions: Record<string, string> = {
  founder_inbox_viewed: "Inbox opened",
  business_profile_viewed: "Business record opened",
  founder_migrated: "Existing founder carried over",
  founder_granted: "Founder access granted",
  founder_added: "Founder added",
  founder_revoked: "Founder access removed",
  founder_removed: "Founder removed",
  business_reviewed: "Manual review saved",
  business_profile_saved: "Business details saved by the owner",
  simulation_opt_in_changed: "Local simulation switched on or off",
  purchase_simulated: "Simulated purchase",
  subscription_active: "Simulated plan reactivated",
  subscription_cancelled: "Simulated plan cancelled",
};
export const activityLabel = (action: string) => actions[action] ?? words(action);

export function LoadError({ title = "These records did not load. Refresh the page to try again." }: { title?: string }) {
  return <Banner status="error" role="alert" title={title} />;
}

/** One fact with a line that qualifies it. */
export function Detail({ children, note }: { children: React.ReactNode; note: React.ReactNode }) {
  return <VStack gap={0.5}><Text>{children}</Text><Text type="supporting" color="secondary">{note}</Text></VStack>;
}

export function ActivityList({ activity, empty }: { activity: Activity[]; empty: string }) {
  if (!activity.length) return <Text as="p" color="secondary">{empty}</Text>;
  return (
    <List hasDividers edge="flush">
      {activity.map((item) => (
        <ListItem
          key={item.id}
          align="first-line"
          label={<Text>{activityLabel(item.action)}</Text>}
          description={item.organisation_id && item.business_name ? <Link href={`/admin/businesses/${item.organisation_id}`}>{item.business_name}</Link> : undefined}
          endContent={<Text as="span" type="supporting" color="secondary"><time dateTime={item.occurred_at}>{timeLabel(item.occurred_at)}</time></Text>}
        />
      ))}
    </List>
  );
}
