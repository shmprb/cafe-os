import Link from "next/link";
import { ArrowRight, CircleAlert, CircleCheck, Clock3, Coffee, type LucideIcon } from "lucide-react";
import type { Balance, Claim, Reward } from "@/lib/api";
import { money } from "./format";
import "./flows.css";

export function FlowHeader({
  title, description, children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return <header className="loyal-header"><div><h1>{title}</h1><p>{description}</p></div>{children}</header>;
}

export function PanelTitle({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return <header className="loyal-panel-head"><span className="loyal-icon"><Icon size={19} /></span><div><h2>{title}</h2>{children && <p>{children}</p>}</div></header>;
}

export function Empty({
  icon: Icon = Coffee, title, description, href, action,
}: {
  icon?: LucideIcon; title: string; description: string; href?: string; action?: string;
}) {
  return <div className="loyal-empty"><span className="loyal-icon"><Icon size={24} /></span><h2>{title}</h2><p>{description}</p>{href && <Link className="loyal-btn" href={href}>{action}<ArrowRight size={17}/></Link>}</div>;
}

export function Notice({ children, tone = "error" }: { children: React.ReactNode; tone?: "error" | "good" | "info" }) {
  const Icon = tone === "good" ? CircleCheck : tone === "info" ? Clock3 : CircleAlert;
  return <div className={`loyal-notice loyal-notice--${tone}`} role={tone === "error" ? "alert" : "status"}><Icon size={19} /><div>{children}</div></div>;
}

export function Balances({ balance }: { balance: Balance }) {
  return <dl className="loyal-balances"><div><dt>Available</dt><dd>{balance.available.toLocaleString("en-IN")}</dd></div><div><dt>Pending</dt><dd>{balance.pending.toLocaleString("en-IN")}</dd></div><div><dt>Reserved</dt><dd>{balance.reserved.toLocaleString("en-IN")}</dd></div></dl>;
}

export function RewardCopy({ reward }: { reward: Reward }) {
  return <><strong>{reward.item}</strong><span>{reward.size} · Minimum {money(reward.minimum)} paid subtotal</span></>;
}

export function Status({ status }: { status: Claim["status"] | "corrected" | "reversed" }) {
  const label = status === "requested" ? "Awaiting approval" : status[0].toUpperCase() + status.slice(1);
  return <span className={`loyal-status loyal-status--${status}`}>{label}</span>;
}

export function ReceiptFields({ daily, date, receipt, series, onDate, onReceipt, onSeries, disabled }: {
  daily: boolean; date: string; receipt: string; series: string; onDate: (value: string) => void;
  onReceipt: (value: string) => void; onSeries: (value: string) => void; disabled?: boolean;
}) {
  return <div className="loyal-field-grid">
    <label className="loyal-field"><span>POS receipt number</span><input className="loyal-input" required value={receipt} maxLength={64} spellCheck={false} autoComplete="off" onChange={(event) => onReceipt(event.target.value)} disabled={disabled} /></label>
    {daily && <>
      <label className="loyal-field"><span>Business date (IST)</span><input className="loyal-input" type="date" required value={date} onChange={(event) => onDate(event.target.value)} disabled={disabled} /></label>
      <label className="loyal-field"><span>Receipt series</span><input className="loyal-input" required value={series} maxLength={20} pattern="[A-Z0-9_\-]{1,20}" title="Use up to 20 letters, digits, hyphens or underscores." placeholder="TILL1" autoCapitalize="characters" spellCheck={false} autoComplete="off" onChange={(event) => onSeries(event.target.value.toUpperCase())} disabled={disabled} /></label>
    </>}
  </div>;
}
