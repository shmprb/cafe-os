import { Suspense } from "react";
import { loadOwner } from "@/features/owner/access";
import { createClient } from "@/lib/supabase/server";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { MediaTheme } from "@astryxdesign/core/theme";
import { Rolling } from "@/features/commerce/rolling";
import { Page, PageHeader, PageSection } from "@/components/layout/page";
import { OverviewFilters } from "./filters";
import { LatestSales } from "./latest-sales";
import s from "./overview.module.css";

export const metadata = { title: "Overview" };

type Overview = {
  sales: number; enrolled: number; earned: number; redeemed: number; unresolved: number;
  recent: { id: string; receipt: string; name: string; outlet: string; at: string; earned: number; spent: number; status: string }[];
};
type Filters = { outlet?: string; day?: string };
const timezone = "Asia/Kolkata";
const isoDate = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: timezone });
const displayDate = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: timezone });
const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: timezone });
const number = new Intl.NumberFormat("en-IN");

async function OverviewScreen({ searchParams }: { searchParams: Promise<Filters> }) {
  const [{ cafe, outlets }, filters] = await Promise.all([loadOwner(), searchParams]);
  const currentDay = isoDate.format(new Date());
  const requested = typeof filters.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(filters.day) ? new Date(filters.day + "T12:00:00Z") : null;
  const day = requested && !Number.isNaN(requested.valueOf()) && requested.toISOString().slice(0, 10) === filters.day ? filters.day! : currentDay;
  const outlet = outlets.find((entry) => entry.id === filters.outlet);
  const db = await createClient();
  const { data, error } = await db.rpc("cafe_overview", { c: cafe.id, o: outlet?.id ?? null, day });
  const stats = data as Overview | null;
  const figures = stats ? [
    ["Loyalty sales", stats.sales],
    ["Points earned", stats.earned],
    ["Rewards given", stats.redeemed],
    ["New customers", stats.enrolled],
  ] as const : [];

  return (
    <VStack gap={8}>
      <PageHeader title="Overview" description={displayDate.format(new Date(day + "T12:00:00Z"))}>
        <OverviewFilters outlets={outlets} outlet={outlet?.id ?? ""} day={day} today={currentDay} />
      </PageHeader>
      {error || !stats ? <Banner status="error" role="alert" title="The figures did not load. Refresh the page to try again." /> : (
        <>
          {stats.unresolved > 0 && <Banner
            status="warning"
            title={`${number.format(stats.unresolved)} approved ${stats.unresolved === 1 ? "reward has" : "rewards have"} no receipt`}
            description="The points stay held until you save the receipt or release them."
            endContent={<Button label="Open Recovery" size="sm" href="/protected/owner/recovery" />}
          />}
          <MediaTheme mode="dark">
            <section className={s.day} aria-label="The day in figures">
              <dl>
                {figures.map(([label, value]) => (
                  <div key={label}>
                    <dt><Text color="secondary">{label}</Text></dt>
                    <dd><Rolling value={value} /></dd>
                  </div>
                ))}
              </dl>
              {/* The dome is off once a reward has been given that day. */}
              <div className={s.dome} data-open={stats.redeemed > 0} aria-hidden="true">
                {["closed", "lifted"].map((state) => (
                  // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
                  <img key={state} src={`/landing/dome-${state}.webp`} width={1200} height={900} alt="" />
                ))}
              </div>
            </section>
          </MediaTheme>
          <PageSection title="Latest sales" actions={<Link href="/protected/transactions">All transactions</Link>}>
            {!stats.recent.length ? (
              <EmptyState title="No loyalty sales on this day" description="They appear here as soon as staff save a receipt." actions={<Button label="Open checkout" href="/protected/checkout" />} />
            ) : (
              <LatestSales sales={stats.recent.map((sale) => ({ ...sale, at: clock.format(new Date(sale.at)) }))} />
            )}
          </PageSection>
        </>
      )}
    </VStack>
  );
}

export default function OverviewPage({ searchParams }: { searchParams: Promise<Filters> }) {
  return <Page><Suspense fallback={<Spinner label="Loading overview" />}><OverviewScreen searchParams={searchParams} /></Suspense></Page>;
}
