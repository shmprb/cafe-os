"use client";
import Link from "next/link";
import Image from "next/image";
import { useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  RefreshCcw,
  Check,
  ChevronDown,
  Coffee,
  Gift,
  ReceiptText,
  Store,
  QrCode,
  X,
  PlayCircle,
} from "lucide-react";
import { Brand } from "@/components/layout/brand";
import { LANDING_PLANS, initialDemoState, demoTransition } from "./logic";
const plans = LANDING_PLANS.map(p=>({id:p.code,name:p.name,paise:p.monthlyPaise,detail:p.tagline,features:p.features}));
import rewards from "./rewards.png";
import points from "./points.png";
import s from "./store.module.css";

function Demo() {
  const [sale, setSale] = useState(initialDemoState);
  const step = sale.stage;
  const sheet = useRef<HTMLDialogElement>(null);
  const complete = step === "settled";
  return (
    <div
      className={s.stage}
      id="demo"
      role="region"
      aria-label="Interactive checkout demo"
    >
      <div className={s.ticket}>
        <div className={s.between}>
          <span className={s.tags}>
            <Store size={17} /> Corner Cup
          </span>
          <span className={s.live}>Try a sale</span>
        </div>
        <div className={s.balance}>
          <svg
            viewBox="0 0 160 140"
            fill="none"
            aria-hidden="true"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M95 61q58-16 40 15-9 15-35 12" strokeWidth="9" />
            <ellipse
              cx="77"
              cy="109"
              rx="67"
              ry="15"
              fill="#ffb783"
              stroke="#1e4139"
            />
            <path d="M23 54q2 61 48 61t47-61" fill="#ffba8c" stroke="#183e36" />
            <ellipse
              cx="70"
              cy="54"
              rx="48"
              ry="16"
              fill="#fff5df"
              stroke="#183e36"
            />
            <ellipse
              cx="70"
              cy="56"
              rx="39"
              ry="10"
              fill="#864e35"
              stroke="none"
            />
            <path
              d="M69 63Q36 53 55 50Q62 48 69 53Q81 45 88 51Q93 55 69 63"
              fill="#fff1d2"
              stroke="none"
            />
            <path
              d="M48 31C57 23 40 19 51 9M68 30Q75 23 68 16T72 1M88 29Q95 25 89 18"
              stroke="#ffe5bd"
              strokeWidth="3"
            />
            <path d="M31 73q7 24 25 31" stroke="#ffe5bd" />
            <path
              d="M124 9v23m-10-11h21M10 16v15M3 24h14"
              stroke="#ffb27a"
              strokeWidth="3"
            />
          </svg>
          <span>Available points</span>
          <strong data-balance="available">
            {sale.available.toLocaleString("en-IN")}
          </strong>
          <span>
            Pending <b data-balance="pending">{sale.pending}</b> · Held{" "}
            <b data-balance="held">{sale.held.toLocaleString("en-IN")}</b>
          </span>
        </div>
        <div className={s.between}>
          <span>Paid subtotal</span>
          <b>₹300</b>
        </div>
        <div className={s.between}>
          <span className={s.tags}>
            <Gift size={18} /> Premium coffee
          </span>
          <b>−1,000 pts</b>
        </div>
        <div role="status" className={s.note}>
          {
            {
              ready: "Choose a free coffee for a regular.",
              requested: "Waiting for customer approval on Aarav’s phone.",
              approved:
                "Approved. After payment, save the receipt from your till.",
              settled: "Coffee redeemed. 30 points are pending until tomorrow.",
              declined: "Aarav declined. His points are unchanged.",
            }[step]
          }
        </div>
        <button
          className={s.primary}
          onClick={() =>
            setSale(
              demoTransition(
                sale,
                step === "ready"
                  ? "request"
                  : step === "requested"
                    ? "approve"
                    : step === "approved"
                      ? "settle"
                      : "reset",
              ),
            )
          }
        >
          {
            {
              ready: "Request Premium coffee",
              requested: "Approve as customer",
              approved: "Save POS receipt",
              settled: "Reset demo",
              declined: "Reset demo",
            }[step]
          }
          {complete ? <RefreshCcw size={17} /> : <ArrowRight size={18} />}
        </button>
        {step === "requested" && (
          <button
            className={s.shots}
            onClick={() => setSale(demoTransition(sale, "decline"))}
          >
            Decline reward
          </button>
        )}
      </div>
      <button className={s.shots} onClick={() => sheet.current?.showModal()}>
        See the actual checkout <ArrowUpRight size={16} />
      </button>
      <dialog
        ref={sheet}
        aria-label="Motherboard checkout screenshots"
        className={s.dialog}
      >
        <div className={s.between}>
          <h3>Inside Motherboard</h3>
          <button
            aria-label="Close screenshots"
            onClick={() => sheet.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>Two views from the same fictional sale.</p>
        <div>
          <Image
            src={rewards}
            alt="The real Earn or redeem screen with Premium coffee selected at a ₹300 subtotal."
          />
          <Image
            src={points}
            alt="Motherboard shows 30 points earned and 1,200 available before redeeming."
          />
        </div>
      </dialog>
    </div>
  );
}
const questions = [
  [
    "Do I need to replace my POS?",
    "No. Keep the café’s existing POS for payments and receipts. Staff enter the paid subtotal and receipt in Motherboard to record loyalty.",
  ],
  [
    "Do customers need an app?",
    "No download. Customers sign in with an email code in their browser, link their café account and approve rewards on their phone.",
  ],
  [
    "Can customers order at the table?",
    "Yes. A linked customer scans the table QR, chooses from your menu and pays at the counter. Your team sees the order in their queue.",
  ],
  [
    "When can a customer spend new points?",
    "New points become available the next day in India. You choose the number of points earned per ₹100 and which rewards customers can claim.",
  ],
  [
    "How do I start?",
    "Request an invitation. Once your café is invited, use the same email address to create your account and set up two-step verification. The local pilot uses simulated purchases only.",
  ],
];

export function Storefront() {
  const [interest, choose] = useState("Invitation");
  const [state, update] = useState("idle");
  function select(value: string) {
    choose(value);
    update("idle");
  }
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (state === "sending") return;
    update("sending");
    try {
      const r = await fetch("/api/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(new FormData(form)),
          topic:
            interest === "Support"
              ? "support"
              : interest === "Demo"
                ? "demo"
                : "invitation",
          message:
            interest + " — " + String(new FormData(form).get("message")).trim(),
        }),
      });
      if (!r.ok) throw Error();
      form.reset();
      choose("Invitation");
      update("sent");
    } catch {
      update("failed");
    }
  }
  return (
    <main className={s.site} id="top">
      <header className={s.nav}>
        <a href="#top">
          <Brand />
        </a>
        <nav aria-label="Explore">
          <a href="#features">Features</a>
          <a href="#steps">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className={s.links}>
          <Link href="/auth/login">Sign in</Link>
          <a
            href="#contact"
            onClick={() => select("Invitation")}
            className={s.primary}
          >
            Get invited <ArrowUpRight size={17} />
          </a>
        </div>
      </header>
      <section className={s.hero}>
        <div>
          <span className={s.eyebrow}>
            <Coffee size={19} /> Loyalty for cafés in India
          </span>
          <h1>
            Turn first visits
            <br />
            into <em>regulars.</em>
          </h1>
          <p>
            Give guests a reason to come back. Set rewards, track points and
            take table orders alongside your existing billing system.
          </p>
          <div className={s.links}>
            <a
              className={s.primary}
              href="#contact"
              onClick={() => select("Invitation")}
            >
              Request an invitation <ArrowRight size={19} />
            </a>
            <a href="#demo">
              <PlayCircle size={21} /> Try the demo
            </a>
          </div>
          <small>
            Invite-only pilot. Already invited?{" "}
            <Link href="/auth/sign-up">Create your account</Link>
          </small>
        </div>
        <Demo />
      </section>
      <section id="features" className={s.band}>
        <div className={s.trio}>
          {[
            [
              Gift,
              "Rewards you choose",
              "Set a points rate, pick free items and decide how much a guest needs to spend.",
            ],
            [
              ReceiptText,
              "One balance across outlets",
              "Regulars earn at one branch and redeem at another. Each café’s records stay separate.",
            ],
            [
              QrCode,
              "Orders from the table",
              "Give every table its own QR code. Staff follow each order from the kitchen to the counter.",
            ],
          ].map(([Icon, title, body]) => {
            const Symbol = Icon as typeof Gift;
            return (
              <article key={String(title)}>
                <Symbol size={29} />
                <h3>{String(title)}</h3>
                <p>{String(body)}</p>
              </article>
            );
          })}
        </div>
      </section>
      <section id="steps" className={s.block}>
        <span className={s.eyebrow}>How it works</span>
        <h2>From first bill to free coffee.</h2>
        <div className={s.trio}>
          {[
            [
              "Set up your café",
              "Accept your invite, add an outlet, choose rewards and invite your team.",
            ],
            [
              "Record a visit",
              "With permission, find the guest by mobile number. Record the paid items and receipt from your till.",
            ],
            [
              "Welcome them back",
              "Guests check their balance on their phone and approve a reward before your team serves it.",
            ],
          ].map(([title, body], i) => (
            <article key={title}>
              <b>0{i + 1}</b>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>
      <section id="pricing" className={s.block}>
        <span className={s.eyebrow}>Pricing</span>
        <h2>Illustrative monthly pricing</h2>
        <p>These prices are plainly illustrative. No money changes hands.</p>
        <div className={s.plans}>
          {plans.map((plan) => (
            <article key={plan.id}>
              <h3>{plan.name}</h3>
              <p>{plan.detail}</p>
              <strong>₹{(plan.paise / 100).toLocaleString("en-IN")}</strong> /
              month
              {plan.features.map((f) => (
                <div key={f} className={s.tags}>
                  <Check size={17} />
                  {f}
                </div>
              ))}
              <a
                className={s.primary}
                href="#contact"
                onClick={() => select(plan.name)}
              >
                Request {plan.name} <ArrowRight size={17} />
              </a>
            </article>
          ))}
        </div>
        <Link className={s.manage} href="/protected/owner/subscription">
          Already an owner? Manage subscription <ArrowUpRight size={16} />
        </Link>
      </section>
      <section id="faq" className={s.split}>
        <h2>Common questions</h2>
        <div>
          {questions.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <ChevronDown size={18} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <section id="contact" className={s.split}>
        <div>
          <span className={s.eyebrow}>Contact & support</span>
          <h2>Talk to the team.</h2>
          <p>
            Request an invitation or ask for help. This local preview saves
            messages to the founder inbox. Please use fictional details only.
          </p>
        </div>
        <form
          aria-label="Contact the founder"
          className="stack"
          onSubmit={send}
        >
          <label className="field">
            Topic
            <select
              className="control"
              name="topic"
              value={interest.toLowerCase()}
              onChange={(e) => select(e.target.selectedOptions[0].text)}
            >
              {[
                "Invitation",
                "Demo",
                ...plans.map((p) => p.name),
                "Support",
              ].map((p) => (
                <option key={p} value={p.toLowerCase()}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Your name
            <input className="control" name="name" required maxLength={100} />
          </label>
          <label className="field">
            Email address
            <input
              className="control"
              type="email"
              name="email"
              required
              maxLength={254}
            />
          </label>
          <label className="field">
            Café name (optional)
            <input name="cafe_name" className="control" maxLength={100} />
          </label>
          <label className="field">
            Phone (optional)
            <input className="control" name="phone" type="tel" maxLength={20} />
          </label>
          <label className="field">
            Message
            <textarea
              className="control"
              name="message"
              minLength={10}
              maxLength={600}
              required
            />
          </label>
          <button className={s.primary} disabled={state === "sending"}>
            {state === "sending" ? "Saving…" : "Send to founder inbox"}
            <ArrowRight size={18} />
          </button>
          <span role="status">
            {state === "sent"
              ? "Message received. Saved to the pilot inbox."
              : state === "failed"
                ? "Couldn’t save your request. Check the fields or try again later."
                : ""}
          </span>
        </form>
      </section>
      <footer className={s.nav}>
        <Brand />
        <a href="#contact" onClick={() => select("Support")}>
          Contact support
        </a>
        <Link href="/auth/login">Sign in</Link>
      </footer>
    </main>
  );
}
