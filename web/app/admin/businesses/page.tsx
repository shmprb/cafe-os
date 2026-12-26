import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Search } from "lucide-react";
import { createFounderClient as createClient } from "@/lib/supabase/founder";
import { directoryFilters, directoryHref } from "@/lib/validation/admin";
import { AdminError, Badge, dateLabel, timeLabel, formatCount, reviewLabel } from "@/features/admin/ui";
import type { BusinessDirectory } from "@/features/admin/types";

export const metadata = { title: "Businesses" };

async function Directory({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [query, db] = await Promise.all([searchParams, createClient()]);
  const filters = directoryFilters(query);
  const { data, error } = await db.rpc("cafe_admin_business_list", filters);
  const directory = data as BusinessDirectory | null;
  return (
    <main className="admin-content">
      <header className="admin-page-heading">
        <div>
          <h1>Businesses</h1>
          <p>Find and review registered cafés, including inactive businesses.</p>
        </div>
      </header>
      <form className="admin-card admin-filter-form" method="get" action="/admin/businesses">
        <label className="admin-filter-search">
          <span>Search businesses</span>
          <div className="admin-search-field">
            <Search aria-hidden="true" size={19} />
            <input
              name="q"
              type="search"
              defaultValue={filters.p_search}
              placeholder="Name, legal name or business ID"
              maxLength={100}
            />
          </div>
        </label>
        <label>
          <span>Business status</span>
          <select name="state" defaultValue={filters.p_state}>
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <label>
          <span>Verification</span>
          <select name="review" defaultValue={filters.p_review}>
            <option value="all">All reviews</option>
            <option value="unsubmitted">Not submitted</option>
            <option value="pending">Pending review</option>
            <option value="reviewed">Manually reviewed</option>
            <option value="needs_changes">Needs corrections</option>
          </select>
        </label>
        <button type="submit" className="admin-button">
          Apply filters
        </button>
        <Link className="admin-reset" href="/admin/businesses" prefetch={false}>
          Clear
        </Link>
      </form>
      {error || !directory ? (
        <AdminError />
      ) : (
        <section className="admin-card admin-directory">
          <div className="admin-card-head">
            <h2>Business directory</h2>
            <span className="admin-muted">
              {directory.items.length} on this page · {timeLabel(directory.as_of)} IST
            </span>
          </div>
          {!directory.items.length ? (
            <div className="admin-empty">
              <Building2 aria-hidden="true" size={32} />
              <h3>No matching businesses</h3>
              <p>Try a different name or filter.</p>
              <Link className="admin-text-link" href="/admin/businesses" prefetch={false}>
                Clear filters
              </Link>
            </div>
          ) : (
            <div className="admin-table-scroll" tabIndex={0} role="region" aria-label="Registered businesses">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">Business</th>
                    <th scope="col">Status</th>
                    <th scope="col">Verification</th>
                    <th scope="col">Active outlets</th>
                    <th scope="col">Simulated plan</th>
                    <th scope="col">Registered</th>
                    <th scope="col">
                      <span className="sr-only">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {directory.items.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <Link prefetch={false} href={`/admin/businesses/${b.id}`} className="admin-business-name">
                          {b.name}
                        </Link>
                        <span className="admin-table-sub">{b.legal_name || b.id.slice(0, 8)}</span>
                      </td>
                      <td data-label="Status">
                        <Badge tone={b.active ? "good" : "neutral"}>{b.active ? "Active" : "Inactive"}</Badge>
                      </td>
                      <td data-label="Verification">
                        <Badge
                          tone={
                            b.review_status === "reviewed"
                              ? "good"
                              : b.review_status === "pending" || b.review_status === "needs_changes"
                                ? "warning"
                                : "neutral"
                          }
                        >
                          {reviewLabel(b.review_status)}
                        </Badge>
                      </td>
                      <td data-label="Active outlets">{formatCount(b.outlets)}</td>
                      <td data-label="Simulated plan">{b.simulated_plan_status ?? "None"}</td>
                      <td data-label="Registered">{dateLabel(b.created_at)}</td>
                      <td>
                        <Link
                          prefetch={false}
                          href={`/admin/businesses/${b.id}`}
                          className="admin-row-link"
                          aria-label={`Open ${b.name}`}
                        >
                          <ArrowRight size={18} aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="admin-pagination">
            <span>{filters.p_before_at ? "Older registrations" : "Newest registrations first"}</span>
            <div>
              {filters.p_before_at && (
                <Link className="admin-secondary" prefetch={false} href={directoryHref(filters)}>
                  First page
                </Link>
              )}
              {directory.next && (
                <Link className="admin-button" prefetch={false} href={directoryHref(filters, directory.next)}>
                  Next page <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

export default function BusinessDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <p className="loading" role="status">
          Loading businesses.
        </p>
      }
    >
      <Directory searchParams={searchParams} />
    </Suspense>
  );
}
