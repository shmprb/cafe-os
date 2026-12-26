"use client";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { Star } from "lucide-react";
import { call } from "@/lib/api";
import { Share, Card, type Brand } from "./shared";
type Member = {
  brand: Brand | null;
  invite: string | null;
  friends: number;
  joined: boolean;
  sms: boolean;
  whatsapp: boolean;
  birthday: string | null;
  anniversary: string | null;
  offers: {
    id: string;
    title: string;
    body: string;
    code: string | null;
    gift: string;
  }[];
};
function Occasion({
  label,
  name,
  value,
}: {
  label: string;
  name: string;
  value: string | null;
}) {
  const [month, day] = value?.split("-") || [];
  return (
    <div className="club-line">
      <label>
        {label} month
        <select name={name + "Month"} defaultValue={month || ""}>
          <option value="">None</option>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={String(i + 1).padStart(2, "0")}>
              {new Date(2000, i, 1).toLocaleString("en-IN", { month: "long" })}
            </option>
          ))}
        </select>
      </label>
      <label>
        {label} day
        <input
          type="number"
          min={1}
          max={31}
          name={name + "Day"}
          defaultValue={day}
        />
      </label>
    </div>
  );
}
export function Club({
  cafe,
  member,
  points,
  invite,
  focus,
}: {
  cafe: { name: string; id: string };
  member: string;
  points: number;
  invite?: string;
  focus?: string;
}) {
  const [profile, set] = useState<Member>();
  const [stars, rate] = useState(0);
  const [busy, lock] = useState(false);
  const [notice, show] = useState("");
  const [error, fail] = useState("");
  const feedback = useRef<HTMLElement>(null);
  const referral = useRef<HTMLElement>(null);
  const c = cafe.id;
  useEffect(() => {
    let active = true;
    void call<Member>("cafe_club", { c, action: "read", payload: {} })
      .then((x) => {
        if (active) set(x);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [c]);
  const ready = !!profile;
  useEffect(() => {
    if (ready)
      (invite
        ? referral
        : focus === "feedback"
          ? feedback
          : null
      )?.current?.scrollIntoView({ block: "center" });
  }, [ready, focus, invite]);
  async function save(action: string, payload: object, msg: string) {
    lock(true);
    fail("");
    show("");
    try {
      set(await call<Member>("cafe_club", { c, action, payload }));
      show(msg);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Please try again.");
    } finally {
      lock(false);
    }
  }
  function prefs(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    function date(key: string) {
      const m = form.get(key + "Month"),
        d = form.get(key + "Day");
      if (!m && !d) return null;
      if (!m || !d || Number(d) > new Date(2000, Number(m), 0).getDate())
        return "invalid";
      return m + "-" + String(d).padStart(2, "0");
    }
    const birthday = date("birthday"),
      anniversary = date("anniversary");
    if (birthday === "invalid" || anniversary === "invalid") {
      fail("Choose a valid month and day, or clear both fields.");
      return;
    }
    void save(
      "preferences",
      {
        sms: form.has("sms"),
        whatsapp: form.has("whatsapp"),
        birthday,
        anniversary,
      },
      "Your preferences are saved.",
    );
  }
  const p = profile;
  const b = p?.brand;
  return (
    <div className="club">
      {p && (
        <div className="club-grid">
          <div className="club-stack">
            {b && (
              <Card
                name={cafe.name}
                brand={b}
                member={member}
                points={points}
              />
            )}
            {p.offers.map((o) => (
              <section className="club-stack" key={o.id}>
                <h2>{o.title}</h2>
                <p>{o.body}</p>
                {o.code && (
                  <>
                    <strong>{o.gift}</strong>
                    <small>Show this one-use voucher at the café</small>
                    <code>{o.code}</code>
                  </>
                )}
              </section>
            ))}
            {b?.reward && (
              <section ref={referral} className="club-stack">
                <h2>Refer a friend</h2>
                <p>
                  You both receive {b.reward} after your friend’s first paid
                  visit.
                </p>
                {invite && !p.joined && invite !== p.invite && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      void save(
                        "refer",
                        { invite },
                        "Referral accepted. Make your first purchase to earn your reward.",
                      )
                    }
                  >
                    Accept referral
                  </button>
                )}
                {p.joined && <strong>Referral accepted</strong>}
                {p.invite ? (
                  <>
                    <Share
                      url={
                        window.location.origin +
                        "/my?c=" +
                        c +
                        "&invite=" +
                        p.invite
                      }
                    />
                    <small>Friends joined · {p.friends}</small>
                  </>
                ) : (
                  <small>Make a purchase to unlock your invitation link.</small>
                )}
              </section>
            )}
          </div>
          <div className="club-stack">
            <section ref={feedback} className="club-stack">
              <h2>How was your visit?</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(
                    "feedback",
                    { stars, note: new FormData(e.currentTarget).get("note") },
                    "Feedback saved. Thank you!",
                  );
                }}
              >
                <div className="club-line stars">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <button
                      type="button"
                      key={i}
                      aria-label={i + " stars"}
                      aria-pressed={stars === i}
                      onClick={() => rate(i)}
                    >
                      <Star fill={stars >= i ? "currentColor" : "none"} />
                    </button>
                  ))}
                </div>
                <label>
                  Private feedback
                  <textarea
                    name="note"
                    rows={2}
                    maxLength={500}
                    placeholder="What could we improve?"
                  />
                </label>
                <small>
                  Shared with the café owner. Sending again updates today’s
                  feedback.
                </small>
                <button disabled={busy || !stars}>Send feedback</button>
              </form>
              {b?.review && (
                <a
                  className="club-btn quiet"
                  href={b.review}
                  target="_blank"
                  rel="noreferrer"
                >
                  Write a Google review ↗
                </a>
              )}
            </section>
            <section>
              <form onSubmit={prefs}>
                <h2>Offers & dates</h2>
                <small>
                  Optional reminders and promotions from {cafe.name} on your
                  registered mobile. Untick and save to unsubscribe at any time.
                  Your points stay the same.
                </small>
                <label>
                  <input name="sms" type="checkbox" defaultChecked={p.sms} />
                  SMS offers
                </label>
                <label>
                  <input
                    name="whatsapp"
                    type="checkbox"
                    defaultChecked={p.whatsapp}
                  />
                  WhatsApp offers
                </label>
                <Occasion name="birthday" label="Birthday" value={p.birthday} />
                <Occasion
                  name="anniversary"
                  label="Anniversary"
                  value={p.anniversary}
                />
                <button disabled={busy}>Save preferences</button>
              </form>
            </section>
          </div>
        </div>
      )}
      {(notice || error) && (
        <p
          className="club-alert"
          style={{ position: "sticky", bottom: "1rem" }}
          role={error ? "alert" : "status"}
        >
          {error || notice}
        </p>
      )}
    </div>
  );
}
