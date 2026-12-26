"use client";
import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { RefreshCw, Download } from "lucide-react";
import { call } from "@/lib/api";
import { Card, Share, type Brand } from "./shared";
const tabs = [
  "Campaigns",
  "Automations",
  "Segments",
  "Feedback",
  "Loyalty card",
  "Referrals",
  "Smart QR",
  "Channels",
  "Analytics",
] as const;
type Tab = (typeof tabs)[number];
const groups = {
  all: "All members",
  welcome: "New members · 24 hours",
  first: "First visit",
  repeat: "Repeat visits",
  inactive: "Away 30+ days",
  birthday: "Birthday today",
  anniversary: "Anniversary today",
};
type Audience = keyof typeof groups;
type Channel = "portal" | "sms" | "whatsapp";
const channels = {
  portal: "Customer portal",
  sms: "SMS",
  whatsapp: "WhatsApp",
};
type Campaign = {
  id: string;
  title: string;
  channel: Channel;
  audience: Audience;
  recurring: boolean;
  starts: string;
  body: string;
  gift: string;
  header: string;
  active: boolean;
  completed: string | null;
  counts: Record<string, number>;
  used: number;
  cost: number | null;
  estimated: number;
};
type Dashboard = {
  brand: Brand;
  segments: Partial<
    Record<Audience, { total: number; sms: number; whatsapp: number }>
  >;
  referrals: number;
  earned: number;
  referralReviews: {
    code: string;
    gift: string;
    used: string;
    reversed: string;
    reason: string;
  }[];
  redeemed: string | null;
  ratings: { name: string; stars: number; written: string; note: string }[];
  campaigns: Campaign[];
};
type Save = (
  action: string,
  payload: object,
  notice: string,
) => Promise<boolean>;
const rupees = (p: number) => "₹" + (p / 100).toFixed(2);
const day = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }) + " IST";
function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="club-stat">
      <small>{label}</small>
      <b>{value}</b>
    </div>
  );
}
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >;
}
function Qr({ title, url }: { title: string; url: string }) {
  const [src, set] = useState("");
  useEffect(() => {
    void QRCode.toDataURL(url, { width: 640, margin: 4 }).then(set);
  }, [url]);
  return (
    <section className="club-stack">
      <h2>{title}</h2>
      <div
        className="club-qr"
        role="img"
        aria-label={title + " QR code"}
        style={{ backgroundImage: "url(" + src + ")" }}
      />
      <Share url={url} />
      <a className="club-btn" download={title + ".png"} href={src}>
        <Download size={16} />
        Download PNG
      </a>
    </section>
  );
}
function Identity({ name, b, save }: { name: string; b: Brand; save: Save }) {
  const [draft, set] = useState(b);
  const [error, fail] = useState("");
  async function logo(file: File) {
    try {
      if (
        !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
        file.size > 5000000
      )
        throw Error();
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 48;
      const ctx = canvas.getContext("2d")!;
      const scale = 48 / Math.max(bitmap.width, bitmap.height);
      const w = bitmap.width * scale,
        h = bitmap.height * scale;
      ctx.drawImage(bitmap, (48 - w) / 2, (48 - h) / 2, w, h);
      bitmap.close();
      const logo = canvas.toDataURL();
      if (logo.length > 11000) throw Error();
      set((old) => ({ ...old, logo }));
      fail("");
    } catch {
      fail("Choose a simpler JPG, PNG or WebP logo under 5 MB.");
    }
  }
  return (
    <div className="club-grid">
      <section>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const { title, colour, logo, review, reward } = draft;
            void save(
              "brand",
              { title, colour, logo, review, reward },
              "Loyalty card and links saved.",
            );
          }}
        >
          <h2>Card design</h2>
          <label>
            Program name
            <input
              required
              maxLength={60}
              value={draft.title}
              onChange={(e) => set({ ...draft, title: e.target.value })}
            />
          </label>
          <label>
            Brand colour
            <input
              type="color"
              value={draft.colour}
              onChange={(e) => set({ ...draft, colour: e.target.value })}
            />
          </label>
          <label>
            Café logo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void logo(file);
              }}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          {draft.logo && (
            <button
              className="quiet"
              type="button"
              onClick={() => set({ ...draft, logo: "" })}
            >
              Remove logo
            </button>
          )}
          <label>
            Google review link
            <input
              type="url"
              placeholder="https://g.page/r/…/review"
              value={draft.review}
              maxLength={500}
              onChange={(e) => set({ ...draft, review: e.target.value })}
            />
          </label>
          <small>
            Use the review link from your Google Business Profile. All members
            see the same invitation, regardless of rating.
          </small>
          <button>Save loyalty card</button>
        </form>
      </section>
      <div className="club-stack">
        <Card name={name} brand={draft} points={1200} member="Sample member" />
        <small>
          Preview with a sample balance. Members see their own points.
        </small>
      </div>
    </div>
  );
}
function Composer({
  auto,
  d,
  save,
}: {
  auto: boolean;
  d: Dashboard;
  save: Save;
}) {
  const [channel, setChannel] = useState<Channel>("portal");
  const [audience, setAudience] = useState<Audience>(auto ? "welcome" : "all");
  const [rate, price] = useState(0);
  const [body, setBody] = useState("");
  const n =
    d.segments[audience]?.[channel === "portal" ? "total" : channel] || 0;
  const header =
    channel === "sms"
      ? d.brand.sms_header
      : channel === "whatsapp"
        ? d.brand.wa_header
        : "";
  const [id] = useState(() => crypto.randomUUID());
  async function submit(e: FormEvent<HTMLFormElement>) {
    const f = fields(e);
    await save(
      "create",
      {
        id,
        title: f.title,
        body,
        gift: f.gift,
        template: f.template || "",
        rate: channel === "portal" ? 0 : rate,
        channel,
        audience,
        recurring: auto,
        starts: f.starts
          ? new Date(f.starts + ":00+05:30").toISOString()
          : null,
      },
      auto ? "Automation enabled." : "Campaign scheduled.",
    );
  }
  return (
    <div className="club-grid">
      <section>
        <form onSubmit={submit}>
          <h2>{auto ? "New automation" : "New campaign"}</h2>
          <label>
            Campaign name
            <input
              name="title"
              maxLength={60}
              required
              placeholder="Afternoon coffee"
            />
          </label>
          <label>
            {auto ? "Trigger" : "Audience"}
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as Audience)}
            >
              {Object.entries(groups)
                .filter(([k]) => !auto || k !== "all")
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          {auto && (
            <small>
              Welcome and first visits run once per member. Repeat visits run
              from visit two. Inactivity runs once per lapse. Special dates run
              annually, in India time.
            </small>
          )}
          <label>
            Channel
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as Channel)}
            >
              {Object.entries(channels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {channel !== "portal" && (
            <>
              <small>
                {header
                  ? "Header · " + header
                  : "Set your header in Channels first."}{" "}
                External messages stay in preview until a provider is enabled.
              </small>
              <label>
                {channel === "sms"
                  ? "MSG91 template ID"
                  : "WhatsApp template name"}
                <input
                  name="template"
                  required
                  maxLength={100}
                  pattern="[a-zA-Z0-9_]+"
                />
              </label>
              <label>
                Estimated paise per message
                <input
                  type="number"
                  value={rate}
                  min={0}
                  max={100000}
                  onChange={(e) => price(Number(e.target.value))}
                />
              </label>
            </>
          )}
          <label>
            Message
            <textarea
              required
              rows={3}
              maxLength={360}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Come in for a treat this week."
            />
          </label>
          <label>
            One-use reward (optional)
            <input name="gift" placeholder="Free cookie" maxLength={80} />
          </label>
          <label>
            Start time in India (optional)
            <input name="starts" type="datetime-local" />
          </label>
          <small>
            Leave blank for the next scheduled check. Rewards appear in the
            member portal.
          </small>
          <button>{auto ? "Enable automation" : "Schedule campaign"}</button>
        </form>
      </section>
      <section className="club-stack">
        <h2>Preview</h2>
        <div className="club-stats">
          <Stat value={n} label={auto ? "Matching now" : "Eligible now"} />
          <Stat
            value={rupees(rate * n * (channel === "portal" ? 0 : 1))}
            label="Estimated per run"
          />
        </div>
        <strong>{header || channels[channel]}</strong>
        <p>{body || "Your message will appear here."}</p>
        <small>
          Recipients are checked again at send time. SMS and WhatsApp require
          separate opt-ins.
        </small>
      </section>
    </div>
  );
}
export function Marketing({ cafe, name }: { cafe: string; name: string }) {
  const [tab, select] = useState<Tab>("Campaigns");
  const [data, set] = useState<Dashboard>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [notice, show] = useState("");
  const [open, toggle] = useState(false);
  useEffect(() => {
    let active = true;
    void call<Dashboard>("cafe_marketing", {
      c: cafe,
      action: "read",
      payload: {},
    })
      .then((x) => {
        if (active) set(x);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [cafe]);
  const save: Save = async (action, payload, msg) => {
    if (busy) return false;
    lock(true);
    fail("");
    show("");
    try {
      const next = await call<Dashboard>("cafe_marketing", {
        c: cafe,
        action,
        payload,
      });
      set(next);
      show(next.redeemed ? "Redeemed · " + next.redeemed : msg);
      if (action === "create") toggle(false);
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : "Please try again.");
      return false;
    } finally {
      lock(false);
    }
  };
  const d = data;
  const auto = tab === "Automations";
  const analytics = tab === "Analytics";
  const list =
    d?.campaigns.filter((q) => analytics || q.recurring === auto) || [];
  const base =
    typeof window === "undefined"
      ? ""
      : window.location.origin + "/my?c=" + cafe;
  const b = d?.brand;
  return (
    <div className="club">
      <div className="club-line">
        <header>
          <h1 className="page-title">Marketing</h1>
          <p>Member offers, feedback and loyalty for {name}</p>
        </header>
        <button
          className="quiet"
          disabled={busy}
          onClick={() => void save("read", {}, "Updated.")}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      <nav aria-label="Marketing tools" className="club-tabs">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => {
              select(t);
              toggle(false);
              show("");
              fail("");
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      {error && (
        <p className="club-alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="club-alert" role="status">
          {notice}
        </p>
      )}
      {!d && !error && <p>Loading members…</p>}
      {d && b && (
        <fieldset disabled={busy}>
          {d.referralReviews.length > 0 && (
            <div className="club-alert" role="alert">
              <strong>Used referral vouchers need manual review</strong>
              {tab === "Referrals" ? (
                <>
                  <p>
                    The qualifying sales were reversed. Check each reward against
                    the till before making a correction. These vouchers stay used.
                  </p>
                  <ul>
                    {d.referralReviews.map((v) => (
                      <li key={v.code}>
                        <code>{v.code}</code> · {v.gift} · Used {day(v.used)}
                        <br />
                        Reversed {day(v.reversed)} · {v.reason}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <button type="button" onClick={() => select("Referrals")}>
                  Review vouchers ({d.referralReviews.length})
                </button>
              )}
            </div>
          )}
          {(tab === "Campaigns" || auto || analytics) && (
            <>
              <div className="club-line">
                <h2>
                  {analytics
                    ? "Campaign performance"
                    : auto
                      ? "Automated offers"
                      : "One-time campaigns"}
                </h2>
                {!analytics && (
                  <button onClick={() => toggle(!open)}>
                    {open ? "Close" : auto ? "New automation" : "New campaign"}
                  </button>
                )}
              </div>
              {open && <Composer auto={auto} d={d} save={save} />}
              {analytics && (
                <div className="club-stats">
                  <Stat label="Campaigns" value={list.length} />
                  <Stat
                    label="Rewards used"
                    value={list.reduce((n, q) => n + q.used, 0)}
                  />
                  <Stat
                    label="Estimated cost"
                    value={rupees(list.reduce((n, q) => n + q.estimated, 0))}
                  />
                </div>
              )}
              {!list.length && !open && (
                <section className="club-stack">
                  <h2>
                    {analytics
                      ? "No results yet"
                      : auto
                        ? "Make the next visit count"
                        : "Start with a member offer"}
                  </h2>
                  <p>
                    {analytics
                      ? "Results appear after the first campaign runs."
                      : auto
                        ? "Celebrate birthdays, thank regulars or welcome someone back after 30 days away."
                        : "Choose a group, write your message and add an optional voucher."}
                  </p>
                </section>
              )}
              {list.map((q) => (
                <section key={q.id} className="club-stack">
                  <div className="club-line">
                    <h2>{q.title}</h2>
                    <span className="badge">
                      {q.completed
                        ? "Processed"
                        : !q.active
                          ? "Paused"
                          : new Date(q.starts) > new Date()
                            ? "Scheduled"
                            : q.recurring
                              ? "Active"
                              : "Due"}
                    </span>
                  </div>
                  <small>
                    {channels[q.channel]} · {groups[q.audience]} ·{" "}
                    {day(q.starts)}
                  </small>
                  <p>{q.body}</p>
                  {q.gift && <strong>{q.gift}</strong>}
                  <div className="club-line">
                    <span>
                      {Object.entries(q.counts)
                        .map(([k, v]) => v + " " + k)
                        .join(" · ") || "No messages yet"}{" "}
                      · {q.used} redeemed
                    </span>
                    {!q.completed && (
                      <button
                        className="quiet"
                        onClick={() =>
                          void save(
                            q.active ? "pause" : "resume",
                            { id: q.id },
                            "Schedule updated.",
                          )
                        }
                      >
                        {q.active ? "Pause" : "Resume"}
                      </button>
                    )}
                  </div>
                  <small>
                    Estimated {rupees(q.estimated)} ·{" "}
                    {q.cost === null
                      ? "Awaiting provider charges"
                      : "Reported " + rupees(q.cost)}
                  </small>
                </section>
              ))}
              <p>
                Preview messages stay local. Accepted means the provider
                received the request. Delivery and final costs depend on
                provider reports.
              </p>
            </>
          )}
          {tab === "Loyalty card" && <Identity name={name} b={b} save={save} />}
          {tab === "Segments" && (
            <>
              <p>
                Groups update with each paid visit. A member can appear in
                several groups.
              </p>
              <div className="club-grid">
                {Object.entries(groups).map(([key, label]) => {
                  const s = d.segments[key as Audience];
                  return (
                    <section className="club-stack" key={key}>
                      <h2>{label}</h2>
                      <div className="club-stats">
                        <Stat label="Members" value={s?.total || 0} />
                        <Stat label="SMS" value={s?.sms || 0} />
                        <Stat label="WhatsApp" value={s?.whatsapp || 0} />
                      </div>
                    </section>
                  );
                })}
              </div>
            </>
          )}
          {tab === "Feedback" && (
            <div className="club-grid">
              <section className="club-stack">
                <h2>Recent feedback</h2>
                <div className="club-stats">
                  <Stat label="Latest ratings" value={d.ratings.length} />
                  <Stat
                    label="Average out of 5"
                    value={
                      d.ratings.length
                        ? (
                            d.ratings.reduce((n, r) => n + r.stars, 0) /
                            d.ratings.length
                          ).toFixed(1)
                        : "—"
                    }
                  />
                </div>
                {d.ratings.map((r) => (
                  <div className="club-row" key={r.written}>
                    <strong>
                      {r.name} · {r.stars}/5
                    </strong>
                    <p>{r.note}</p>
                    <small>{day(r.written)}</small>
                  </div>
                ))}
                <small>Latest 100 ratings, one per member per day.</small>
              </section>
              <section className="club-stack">
                <h2>Online reviews</h2>
                <p>
                  Every member can share an honest review directly on Google.
                  Private feedback stays here.
                </p>
                {b.review && (
                  <a
                    className="club-btn"
                    href={b.review}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Check review link
                  </a>
                )}
                <button
                  className="quiet"
                  onClick={() => select("Loyalty card")}
                >
                  Configure Google link
                </button>
              </section>
            </div>
          )}
          {tab === "Referrals" && (
            <div className="club-grid">
              <section>
                <form
                  onSubmit={(e) => {
                    const f = fields(e);
                    const { title, colour, logo, review } = b;
                    void save(
                      "brand",
                      { title, colour, logo, review, reward: f.reward },
                      "Referral settings saved.",
                    );
                  }}
                >
                  <h2>Refer a friend</h2>
                  <div className="club-stats">
                    <Stat value={d.referrals} label="Friends joined" />
                    <Stat value={d.earned} label="Qualifying purchases" />
                  </div>
                  <label>
                    Reward for each person
                    <input
                      name="reward"
                      defaultValue={b.reward}
                      maxLength={80}
                      placeholder="Free small coffee"
                    />
                  </label>
                  <small>
                    After a purchase, members can invite friends. Each gets a
                    voucher on the friend’s first paid visit. Clear the reward
                    to stop new referrals.
                  </small>
                  <button>Save referral reward</button>
                </form>
              </section>
              <section>
                <form
                  onSubmit={(e) => {
                    const form = e.currentTarget;
                    const f = fields(e);
                    void save(
                      "redeem",
                      { code: f.code.trim() },
                      "Redeemed.",
                    ).then((ok) => {
                      if (ok) form.reset();
                    });
                  }}
                >
                  <h2>Redeem a voucher</h2>
                  <p>
                    For referrals and campaigns. Check the reward with the
                    customer before marking it used.
                  </p>
                  <label>
                    Voucher code
                    <input
                      required
                      name="code"
                      pattern="[A-Fa-f0-9]{12}"
                      maxLength={12}
                    />
                  </label>
                  <button>Mark as used</button>
                </form>
              </section>
            </div>
          )}
          {tab === "Smart QR" && (
            <>
              <p>
                Print a code or copy its link. New members sign in and enter
                their café invitation. For phone scans use a site address
                reachable from the phone.
              </p>
              <div className="club-grid">
                <Qr title="Join loyalty" url={base + "&focus=join"} />
                <Qr title="Leave feedback" url={base + "&focus=feedback"} />
                {b.review ? (
                  <Qr title="Review on Google" url={b.review} />
                ) : (
                  <button onClick={() => select("Loyalty card")}>
                    Add a review link
                  </button>
                )}
              </div>
            </>
          )}
          {tab === "Channels" && (
            <section>
              <form
                onSubmit={(e) =>
                  void save(
                    "channels",
                    fields(e),
                    "Headers saved for new campaigns.",
                  )
                }
              >
                <h2>Messaging channels</h2>
                <p>
                  Local preview · No external delivery. Use approved provider
                  details. Saving a header here does not register it.
                </p>
                <label>
                  SMS sender header
                  <input
                    name="sms_header"
                    pattern="[A-Z0-9]{6}"
                    maxLength={6}
                    placeholder="COFFEE"
                    defaultValue={b.sms_header}
                  />
                </label>
                <small>
                  Six uppercase letters or digits. Match the sender and approved
                  SMS template configured in MSG91.
                </small>
                <label>
                  WhatsApp template header
                  <input
                    name="wa_header"
                    maxLength={60}
                    defaultValue={b.wa_header}
                    placeholder={name}
                  />
                </label>
                <small>
                  Use a Meta template with a text header and a body variable.
                  Provider credentials stay on the private worker.
                </small>
                <button>Save headers</button>
              </form>
            </section>
          )}
        </fieldset>
      )}
    </div>
  );
}
