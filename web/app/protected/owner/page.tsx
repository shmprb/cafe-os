import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, BadgeCheck, CalendarDays, CircleAlert, Coffee, Gift, ReceiptText, Sparkles, Store, UserRoundPlus } from "lucide-react";
import { loadOwner } from "@/features/owner/access";
import { createClient } from "@/lib/supabase/server";
import "./overview.css";

export const metadata = { title: "Overview" };

type Overview = {
  sales: number; enrolled: number; earned: number; redeemed: number; unresolved: number;
  recent: { id: string; receipt: string; name: string; outlet: string; at: string; earned: number; spent: number; status: string }[];
};
type Filters = { outlet?: string; day?: string };
const timezone = "Asia/Kolkata";
const isoDate = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: timezone });
const displayDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: timezone });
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
  const tiles = stats ? [
    { label: "Loyalty checkouts", value: stats.sales, icon: ReceiptText },
    { label: "New customers", value: stats.enrolled, icon: UserRoundPlus },
    { label: "Points earned", value: stats.earned, icon: Sparkles },
    { label: "Rewards redeemed", value: stats.redeemed, icon: Gift },
  ] : [];

  return (
    <div className="overview">
      <section className="overview-hero">
        <div className="overview-hero-content">
          <span className="overview-date"><CalendarDays size={16} aria-hidden="true" />{displayDate.format(new Date(currentDay + "T12:00:00Z"))}</span>
          <h1>Overview</h1>
          <p>Your loyalty activity at {cafe.name}.</p>
          <Link className="overview-action" href="/protected/checkout">Open checkout<ArrowRight size={18} aria-hidden="true" /></Link>
        </div>
        <div className="overview-hero-mark" aria-hidden="true"><Coffee strokeWidth={.75} /><span /></div>
      </section>
      <form className="overview-filters" action="/protected/owner">
        <label className="field">Outlet<select className="control" name="outlet" defaultValue={outlet?.id ?? ""}><option value="">All outlets</option>{outlets.map((entry) => <option value={entry.id} key={entry.id}>{entry.name}{entry.active ? "" : " (inactive)"}</option>)}</select></label>
        <label className="field">Date<input className="control" name="day" type="date" defaultValue={day} max={currentDay} required /></label>
        <button className="button-secondary">Apply filters</button>
      </form>
      {error || !stats ? <p className="notice notice-error" role="alert">Could not load loyalty activity. Refresh to try again.</p> : (
        <>
          <section className="overview-tiles" aria-label="Loyalty activity totals">
            {tiles.map((tile, i) => (
              <div className="panel overview-tile" key={tile.label}>
                <span className={i > 1 ? "overview-tile-icon overview-tile-gold" : "overview-tile-icon"}><tile.icon size={21} strokeWidth={1.85} aria-hidden="true" /></span>
                <strong>{number.format(tile.value)}</strong>
                <span>{tile.label}</span>
              </div>
            ))}
          </section>
          <div className="overview-detail">
            <section className="panel stack">
              <div className="row justify-between"><h2 className="panel-heading">Recent transactions</h2><Link className="text-link text-sm" href="/protected/transactions">All transactions</Link></div>
              {!stats.recent.length ? <div className="empty-state"><ReceiptText size={24} aria-hidden="true" /><p>No transactions for this date and outlet.</p></div> : (
                <div className="data-table-wrap">
                  <table className="data-table">
                    <thead><tr><th scope="col">Receipt</th><th scope="col">Customer / outlet</th><th scope="col">Time</th><th scope="col">Points earned</th><th scope="col">Status</th></tr></thead>
                    <tbody>
                      {stats.recent.map((sale) => (
                        <tr key={sale.id}>
                          <td className="font-bold">{sale.receipt}</td>
                          <td><strong>{sale.name}</strong><br /><span className="subtle">{sale.outlet}</span></td>
                          <td>{clock.format(new Date(sale.at))}</td>
                          <td>{number.format(sale.earned)}</td>
                          <td><span className="pill capitalize">{sale.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="panel stack overview-side">
              <div className="row">{stats.unresolved ? <CircleAlert size={21} className="text-primary" /> : <BadgeCheck size={21} className="text-primary" />}<h2 className="panel-heading">Needs attention</h2></div>
              <p className="subtle">{stats.unresolved ? `${number.format(stats.unresolved)} approved reward ${stats.unresolved === 1 ? "case needs" : "cases need"} review.` : "No approved reward cases need review."}</p>
              <Link className="button-secondary justify-self-start" href="/protected/owner/recovery">View recovery cases</Link>
              {outlet && <p className="row subtle"><Store size={16} aria-hidden="true" />{outlet.name}</p>}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<Filters> }) {
  return <Suspense fallback={<p className="loading" role="status">Loading overview…</p>}><OverviewScreen searchParams={searchParams} /></Suspense>;
}
