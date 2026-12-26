"use client";

import Link from "next/link";
import { ArrowRight, CircleCheck, Coffee, Gift, KeyRound, Store, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { call, type Workspace } from "@/lib/api";
import { SignOut } from "@/components/layout/sign-out";
import { useHydrated } from "@/components/auth/use-hydrated";
import { ReceiptMode } from "@/features/owner/receipt-mode";
import { RewardFields, rewardParams } from "@/features/rewards/reward-fields";
import { invitationFailureMessage } from "@/components/auth/policy";

const stepNames = ["Café details", "Receipt & points", "First reward", "Go live"];

export function Setup({ initial, kind }: { initial: Workspace; kind?: string }) {
  const hydrated = useHydrated();
  const inviteKind = kind === "staff" || kind === "owner" ? kind : undefined;
  const [cafe, setCafe] = useState(initial.cafe?.id);
  const [name, setName] = useState("");
  const [outlet, setOutlet] = useState("");
  const [step, setStep] = useState(initial.cafe ? initial.rewards.some((reward) => reward.active) ? 3 : 2 : 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const owner = Boolean(cafe) || inviteKind === "owner";
  const staff = !cafe && inviteKind === "staff";
  const choice = !owner && !staff;

  function savedInvitation() {
    try {
      const saved = JSON.parse(sessionStorage.getItem("cafe-os:invite") ?? "null");
      if (saved?.kind === inviteKind && saved?.email === initial.email &&
          typeof saved?.code === "string" && /^[0-9a-f]{64}$/.test(saved.code)) return saved.code as string;
    } catch {
      // A fresh code can be entered when the saved invitation is unavailable.
    }
    return "";
  }

  function invite(field: FormDataEntryValue | null) {
    const manual = String(field ?? "").trim().toLowerCase();
    const code = manual || savedInvitation();
    if (!code || !/^[0-9a-f]{64}$/.test(code)) throw new Error("Paste the 64-character invitation code.");
    sessionStorage.setItem("cafe-os:invite", JSON.stringify({ code, email: initial.email, kind: inviteKind }));
    return code;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (staff) {
        await call<string>("cafe_accept_invite", { p_code: invite(form.get("invite")) });
        sessionStorage.removeItem("cafe-os:invite");
        window.location.replace("/protected");
        return;
      }

      if (step === 0) {
        invite(form.get("invite"));
        setName(String(form.get("cafe_name")).trim());
        setOutlet(String(form.get("outlet_name")).trim());
        setStep(1);
      } else if (step === 1) {
        const id = await call<string>("cafe_open_workspace", {
          code: invite(null), cafe_name: name, outlet_name: outlet,
          mode: form.get("mode"), rate: Number(form.get("rate")),
        });
        sessionStorage.removeItem("cafe-os:invite");
        setCafe(id);
        setStep(2);
      } else if (step === 2 && cafe) {
        await call<string>("cafe_reward", rewardParams(cafe, form));
        setStep(3);
      } else if (cafe) {
        await call<string>("cafe_reward", { c: cafe, op: "activate" });
        window.location.replace("/protected/owner");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not complete this step. Please try again.";
      if (message === "MFA_REQUIRED") window.location.replace("/auth/mfa?next=" + encodeURIComponent("/onboarding?kind=owner"));
      else setError(invitationFailureMessage(message));
    } finally {
      setBusy(false);
    }
  }

  if (initial.cafe?.role === "staff") {
    return (
      <div className="panel stack">
        <h1 className="page-title">{initial.cafe.name} is getting ready</h1>
        <p className="page-subtitle">Your workspace is set up for staff access. Ask the owner when loyalty checkout will be available.</p>
        <SignOut />
      </div>
    );
  }

  if (choice) {
    return (
      <section className="stack">
        <header className="page-head"><div><h1 className="page-title">Welcome to Motherboard</h1><p className="page-subtitle">Choose where you’d like to go.</p></div></header>
        <div className="setup-choices">
          <Link className="panel setup-choice" href="/onboarding?kind=owner"><Store /><h2>Set up a café</h2><p>Open a workspace with your owner invitation.</p><ArrowRight size={18} /></Link>
          <Link className="panel setup-choice" href="/onboarding?kind=staff"><Users /><h2>Join your team</h2><p>Use your staff invitation to access checkout.</p><ArrowRight size={18} /></Link>
          <Link className="panel setup-choice" href="/my/link"><Gift /><h2>Link your rewards</h2><p>Connect loyalty points from a café you visit.</p><ArrowRight size={18} /></Link>
        </div>
      </section>
    );
  }

  const invitationField = (
    <label className="field">Invitation code<input className="control" name="invite" autoComplete="off" spellCheck={false} /></label>
  );
  const titles = ["Tell us about your café", "Set up your loyalty rules", "Create your first reward", "Your workspace is ready"];
  const descriptions = [
    "Start with your café and one outlet. You can add more outlets later.",
    "Choose how your POS numbers receipts and how customers earn points.",
    "Choose a food or drink regulars can claim with their points.",
    "Once you activate loyalty, your team can record points at checkout.",
  ];

  return (
    <div className="setup-wizard">
      {owner && (
        <ol className="setup-progress" aria-label="Workspace setup progress">
          {stepNames.map((label, i) => (
            <li key={label} data-complete={i < step} aria-current={i === step ? "step" : undefined}>
              <span>{i < step ? <CircleCheck size={15} aria-hidden="true" /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      )}
      <div className="panel setup-panel">
        <header className="stack">
          <span className="setup-icon">{staff ? <Users size={24} /> : step === 2 ? <Gift size={24} /> : step === 3 ? <CircleCheck size={24} /> : <Coffee size={24} />}</span>
          <div><h1 className="page-title">{staff ? "Join your café team" : titles[step]}</h1><p className="page-subtitle">{staff ? "Use the invitation your owner shared with you." : descriptions[step]}</p></div>
        </header>
        {owner && initial.aal !== "aal2" ? (
          <div className="stack">
            <p className="notice">Verify with an authenticator app before opening your owner workspace.</p>
            <Link className="button justify-self-start" href="/auth/mfa?next=%2Fonboarding%3Fkind%3Downer"><KeyRound size={17} /> Set up two-step verification</Link>
          </div>
        ) : (
          <form className="stack" method="post" onSubmit={submit}>
            {(staff || step === 0) && (hydrated && savedInvitation() ? (
              <details>
                <summary className="text-link cursor-pointer">Use a different invitation code</summary>
                {invitationField}
              </details>
            ) : invitationField)}
            {owner && step === 0 && (
              <div className="form-grid">
                <label className="field">Café name<input className="control" name="cafe_name" defaultValue={name} minLength={2} maxLength={100} required /></label>
                <label className="field">First outlet name<input className="control" name="outlet_name" defaultValue={outlet} minLength={2} maxLength={100} required /></label>
              </div>
            )}
            {owner && step === 1 && (
              <>
                <ReceiptMode />
                <label className="field">Points per ₹100 before GST<input className="control" name="rate" type="number" min={0} max={30} step={1} defaultValue={10} required /><small>Points earned today become available tomorrow.</small></label>
              </>
            )}
            {owner && step === 2 && <><RewardFields /><p className="subtle">One reward can be redeemed per POS receipt.</p></>}
            {owner && step === 3 && (
              <ul className="setup-checks">
                {["Café and first outlet created", "Receipt format and earn rate saved", "First reward added"].map((line) => <li key={line}><CircleCheck size={18} />{line}</li>)}
              </ul>
            )}
            {error && <p className="notice notice-error" role="alert">{error}</p>}
            <div className="row">
              {step === 1 && owner && <button type="button" className="button-secondary" onClick={() => { setError(""); setStep(0); }} disabled={busy}>Back</button>}
              <button className="button" disabled={!hydrated || busy}>{busy ? "Saving…" : staff ? "Accept invitation" : ["Continue", "Save workspace", "Save reward", "Activate loyalty"][step]}<ArrowRight size={17} aria-hidden="true" /></button>
            </div>
          </form>
        )}
        {!cafe && <Link className="text-link justify-self-start text-sm" href="/onboarding">Back to options</Link>}
      </div>
    </div>
  );
}
