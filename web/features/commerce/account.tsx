"use client";
import { useRef, useState, type FormEvent } from "react";
import { call } from "@/lib/api";
import { formatPaise, newRequestId, checkGstinFormat } from "./logic";

type Profile = {
  legal_name: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  gstin: string;
  updated_at: string;
};
type Plan = { code: string; name: string; monthly_paise: number };
type Business = {
  id: string;
  name: string;
  owners: string[];
  simulation_enabled: boolean;
  profile: Profile | null;
  review: { notes: string; status: string } | null;
  subscription: {
    status: string;
    plan_code: string;
    current_period_end: string;
  } | null;
  purchases: {
    id: string;
    created_at: string;
    plan_name: string;
    amount_paise: number;
  }[];
};
export type OwnerData = Business & {
  organisations: { id: string; name: string }[];
  plans: Plan[];
};
type Enquiry = {
  id: string;
  reference: string;
  name: string;
  email: string;
  cafe_name: string;
  phone: string;
  topic: string;
  message: string;
  status: string;
  status_note: string;
  created_at: string;
};
export type FounderData = {
  businesses: Business[];
  enquiries: Enquiry[];
  audit: { id: string; action: string; created_at: string }[];
};
const day = (v: string) =>
  new Date(v).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const formData = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >;
};

function useRecords<T>(initial: T, readOp: string) {
  const [data, setData] = useState(initial),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const lock = useRef(false);
  async function run(
    op: string,
    params: Record<string, unknown>,
    message: string,
    query: Record<string, unknown> = {},
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    let saved = false;
    try {
      if (op) {
        await call(op, params);
        saved = true;
      }
      setData(await call<T>(readOp, query));
      setNotice(message);
      return true;
    } catch (e) {
      setNotice(
        saved
          ? "Saved. Refresh to see the latest details."
          : e instanceof Error
            ? e.message
            : "Refresh to try again.",
      );
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return {
    data,
    busy,
    run,
    setNotice,
    banner: (
      <div
        role="status"
        className={notice ? "panel font-semibold sticky top-3 z-10" : ""}
      >
        {notice}
      </div>
    ),
  };
}
function History({ business: b }: { business: Business }) {
  return (
    <section className="stack">
      <h2 className="panel-heading">Purchase history</h2>
      {b.purchases.length ? (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date (IST)</th>
                <th>Simulated plan</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {b.purchases.map((p) => (
                <tr key={p.id}>
                  <td>{day(p.created_at)}</td>
                  <td>{p.plan_name}</td>
                  <td>{formatPaise(p.amount_paise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="subtle">No simulated purchases yet.</p>
      )}
    </section>
  );
}
export function Subscription({ initial }: { initial: OwnerData }) {
  const {
    data: b,
    run,
    busy,
    banner,
    setNotice,
  } = useRecords(initial, "cafe_owner_subscription");
  const c = b.id,
    profile = b.profile,
    sub = b.subscription;
  const retry = useRef<{ plan: string; c: string; id: string } | null>(null);
  function act(
    action: string,
    message: string,
    args: Record<string, unknown> = {},
  ) {
    return run("cafe_" + action, { c, ...args }, message, { c });
  }
  function save(e: FormEvent<HTMLFormElement>) {
    const fields = formData(e),
      gst = checkGstinFormat(fields.gstin);
    if (!gst.ok) return setNotice(gst.error);
    void act(
      "business_profile_save",
      "Business details saved. " +
        (gst.value ? "GSTIN format was checked only." : ""),
      { ...fields, gstin: gst.value ?? "" },
    );
  }
  async function purchase(e: FormEvent<HTMLFormElement>) {
    const plan = formData(e).plan_code;
    if (!retry.current || retry.current.c !== c || retry.current.plan !== plan)
      retry.current = { c, plan, id: newRequestId() };
    if (
      await act(
        "subscription_purchase",
        "Simulated purchase saved. No payment was taken.",
        { plan_code: plan, request_id: retry.current.id },
      )
    )
      retry.current = null;
  }
  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Subscription</h1>
        <p className="page-subtitle">
          Manage your pilot plan and business details. Changes here won’t
          interrupt café service.
        </p>
      </div>
      {banner}
      <label className="field">
        Organisation
        <select
          className="control"
          disabled={busy}
          value={c}
          onChange={(e) => void run("", {}, "", { c: e.target.value })}
        >
          {b.organisations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-5 lg:grid-cols-2 items-start" key={c}>
        <form key={profile?.updated_at} className="panel stack" onSubmit={save}>
          <h2 className="panel-heading">Business details</h2>
          <p className="subtle">
            Manual review · {b.review?.status.replaceAll("_", " ") ?? "pending"}
            . Use fictional information only. Changes restart review.
          </p>
          <label className="field">
            Legal business name
            <input
              className="control"
              name="legal_name"
              defaultValue={profile?.legal_name}
              required
              maxLength={120}
            />
          </label>
          <label className="field">
            Contact email
            <input
              className="control"
              name="contact_email"
              defaultValue={profile?.contact_email}
              type="email"
              required
              maxLength={254}
            />
          </label>
          <label className="field">
            Contact phone (optional)
            <input
              className="control"
              name="contact_phone"
              defaultValue={profile?.contact_phone ?? ""}
              type="tel"
              maxLength={20}
            />
          </label>
          <label className="field">
            GSTIN (optional, format only)
            <input
              className="control"
              name="gstin"
              defaultValue={profile?.gstin ?? ""}
              maxLength={32}
            />
          </label>
          <label className="field">
            Address (optional)
            <textarea
              className="control"
              name="address"
              defaultValue={profile?.address ?? ""}
              maxLength={400}
            />
          </label>
          <button disabled={busy} className="button">
            Save business details
          </button>
        </form>
        <section className="panel stack">
          <p className="subtle">
            Local simulation is {b.simulation_enabled ? "enabled" : "off"}. No
            real payments or automatic renewals.{" "}
            {b.simulation_enabled
              ? ""
              : "The founder can enable this rehearsal for your café."}
          </p>
          {sub && (
            <>
              <h2 className="panel-heading">Current simulated plan</h2>
              <p>
                <strong>
                  {b.plans.find((p) => p.code === sub.plan_code)?.name}
                </strong>{" "}
                · {sub.status}
              </p>
              <p>Period ends {day(sub.current_period_end)} (IST)</p>
              {sub.status === "active" && (
                <button
                  disabled={busy}
                  className="button-secondary"
                  onClick={() =>
                    void act("subscription_cancel", "Simulated plan cancelled.")
                  }
                >
                  Cancel plan
                </button>
              )}
              {sub.status === "cancelled" && (
                <button
                  disabled={busy || !b.simulation_enabled}
                  className="button-secondary"
                  onClick={() =>
                    void act(
                      "subscription_reactivate",
                      "Simulated plan reactivated.",
                    )
                  }
                >
                  Reactivate plan
                </button>
              )}
            </>
          )}
          {sub?.status !== "active" && (
            <form className="stack" onSubmit={purchase}>
              <fieldset className="stack" disabled={busy}>
                <legend className="panel-heading mb-3">
                  Choose a monthly plan
                </legend>
                {b.plans.map((p, i) => (
                  <label key={p.code} className="panel row">
                    <input
                      type="radio"
                      name="plan_code"
                      value={p.code}
                      defaultChecked={!i}
                      required
                    />
                    {p.name} · {formatPaise(p.monthly_paise)}
                  </label>
                ))}
              </fieldset>
              {!profile && (
                <p className="subtle">
                  Save your business details before checkout.
                </p>
              )}
              <button
                className="button"
                disabled={busy || !profile || !b.simulation_enabled}
              >
                Complete simulated purchase
              </button>
            </form>
          )}
          <History business={b} />
        </section>
      </div>
    </div>
  );
}

export function Founder({ initial }: { initial: FounderData }) {
  const { data, run, busy, banner } = useRecords(initial, "cafe_founder_crm");
  const [filter, setFilter] = useState("");
  const matches = (...values: string[]) =>
    values.join(" ").toLowerCase().includes(filter.trim().toLowerCase());
  const enquiries = data.enquiries.filter((e) =>
    matches(e.name, e.email, e.cafe_name, e.reference, e.status, e.topic),
  );
  const businesses = data.businesses.filter((b) =>
    matches(
      b.name,
      ...b.owners,
      b.profile?.contact_email ?? "",
      b.profile?.legal_name ?? "",
    ),
  );
  return (
    <main className="mx-auto max-w-6xl p-5 stack break-words">
      <header>
        <h1 className="page-title">Founder CRM</h1>
        <p className="page-subtitle">
          Commercial pilot · No staff, customer, loyalty or order data.
        </p>
      </header>
      {banner}
      <label className="field">
        Search enquiries and businesses
        <input
          className="control"
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      <h2 className="panel-heading">Inbox · {enquiries.length}</h2>
      <div className="grid md:grid-cols-2 gap-4">
        {enquiries.map((e) => (
          <article key={e.id} className="panel stack content-start">
            <h3 className="panel-heading">
              {e.name} · {e.topic}
            </h3>
            <p className="subtle">
              {day(e.created_at)} · {e.reference}
            </p>
            <p>
              {e.cafe_name} · {e.email} {e.phone}
            </p>
            <p className="whitespace-pre-wrap">{e.message}</p>
            <form
              className="stack"
              onSubmit={(event) =>
                void run(
                  "cafe_founder_enquiry_update",
                  { eid: e.id, ...formData(event) },
                  "Enquiry updated.",
                )
              }
            >
              <label className="field">
                Status for {e.reference}
                <select
                  className="control"
                  name="new_status"
                  defaultValue={e.status}
                >
                  <option value="new">New</option>
                  <option value="in_review">In review</option>
                  <option value="resolved">Resolved</option>
                </select>
              </label>
              <label className="field">
                Note for {e.reference}
                <input
                  className="control"
                  maxLength={600}
                  name="note"
                  defaultValue={e.status_note ?? ""}
                />
              </label>
              <button disabled={busy} className="button-secondary">
                Update enquiry
              </button>
            </form>
          </article>
        ))}
      </div>
      <h2 className="panel-heading">Businesses · {businesses.length}</h2>
      <div className="grid md:grid-cols-2 gap-4">
        {businesses.map((b) => (
          <article key={b.id} className="panel stack content-start">
            <h3 className="panel-heading">{b.name}</h3>
            <p>{b.owners.join(", ")}</p>
            {b.profile ? (
              <>
                <p>
                  {b.profile.legal_name} · {b.profile.contact_email}{" "}
                  {b.profile.contact_phone}
                  <br />
                  {b.profile.address}
                </p>
                <p>
                  GSTIN ·{" "}
                  {b.profile.gstin
                    ? b.profile.gstin + " · Format checked only"
                    : "Not supplied"}
                </p>
                <form
                  className="stack"
                  key={b.profile.updated_at}
                  onSubmit={(event) =>
                    void run(
                      "cafe_founder_business_review",
                      {
                        c: b.id,
                        ...formData(event),
                        profile_version: b.profile?.updated_at,
                      },
                      "Business review saved.",
                    )
                  }
                >
                  <label className="field">
                    Review status for {b.name}
                    <select
                      className="control"
                      defaultValue={b.review?.status ?? "pending"}
                      name="new_status"
                    >
                      <option value="pending">Pending</option>
                      <option value="reviewed">Reviewed</option>
                      <option value="needs_changes">Needs changes</option>
                    </select>
                  </label>
                  <label className="field">
                    Review notes for {b.name}
                    <textarea
                      className="control"
                      name="note"
                      maxLength={600}
                      defaultValue={b.review?.notes ?? ""}
                    />
                  </label>
                  <button className="button" disabled={busy}>
                    Save review
                  </button>
                </form>
              </>
            ) : (
              <p>Waiting for business details.</p>
            )}
            <p>
              {b.subscription
                ? b.subscription.plan_code +
                  " · " +
                  b.subscription.status +
                  " · ends " +
                  day(b.subscription.current_period_end)
                : "No plan"}
            </p>
            <button
              className="button-secondary"
              disabled={busy}
              onClick={() =>
                void run(
                  "cafe_founder_simulation_opt_in",
                  { c: b.id, enabled: !b.simulation_enabled },
                  "Local simulation updated.",
                )
              }
            >
              {b.simulation_enabled ? "Disable" : "Enable"} local simulation
            </button>
            <History business={b} />
          </article>
        ))}
      </div>
      <details className="panel">
        <summary>Recent activity</summary>
        {data.audit.map((a) => (
          <p key={a.id}>
            {day(a.created_at)} · {a.action.replaceAll("_", " ")}
          </p>
        ))}
      </details>
    </main>
  );
}
