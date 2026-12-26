"use client";

import { Clipboard, UserPlus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { call, type Outlet } from "@/lib/api";
import { useHydrated } from "@/components/auth/use-hydrated";

export type Team = {
  staff: { id: string; email: string; outlets: string[] }[];
  invites: { id: string; email: string; outlet: string; expires: string }[];
};

const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export function TeamPanel({ cafe, outlets, team }: { cafe: string; outlets: Outlet[]; team: Team }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [issued, setIssued] = useState<{ email: string; code: string }>();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmRevoke, setConfirmRevoke] = useState("");
  const active = outlets.filter((outlet) => outlet.active);
  const outletName = (id: string) => outlets.find((o) => o.id === id)?.name ?? "Outlet unavailable";

  useEffect(() => {
    function clearOnLeave() { setIssued(undefined); }
    window.addEventListener("pagehide", clearOnLeave);
    return () => window.removeEventListener("pagehide", clearOnLeave);
  }, []);

  async function update(key: string, work: () => Promise<unknown>, success: string) {
    if (!hydrated || busy) return;
    setBusy(key);
    setError("");
    setMessage("");
    try {
      await work();
      setMessage(success);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    } finally {
      setBusy("");
    }
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const details = new FormData(event.currentTarget);
    const email = String(details.get("email")).trim().toLowerCase();
    void update("invite", async () => {
      const code = await call<string>("cafe_invite_staff", { p_cafe: cafe, p_outlet: details.get("outlet"), p_email: email });
      setIssued({ email, code });
    }, "Invitation created.");
  }

  return (
    <div className="stack">
      {message && <p className="notice" role="status">{message}</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <section className="panel stack">
        <div><h2 className="panel-heading">Invite a staff member</h2><p className="page-subtitle">Give each team member their own sign-in and assign a starting outlet.</p></div>
        {active.length ? (
          <form className="stack" method="post" onSubmit={invite}>
            <div className="form-grid">
              <label className="field">Staff email<input className="control" type="email" name="email" autoComplete="email" maxLength={254} required /></label>
              <label className="field">Starting outlet<select className="control" name="outlet" required>{active.map((outlet) => <option key={outlet.id} value={outlet.id}>{outlet.name}</option>)}</select></label>
            </div>
            <button className="button justify-self-start" disabled={!hydrated || Boolean(busy)}><UserPlus size={17} aria-hidden="true" />{busy === "invite" ? "Creating…" : "Create invitation"}</button>
          </form>
        ) : <p className="subtle">Add an active outlet before inviting staff.</p>}
        {issued && (
          <div className="notice stack">
            <p>Share this code with <strong>{issued.email}</strong>. They’ll need it to join Motherboard with that address.</p>
            <label className="field">Invitation code<input className="control font-mono" readOnly value={issued.code} /></label>
            <div className="row">
              <button className="button-secondary" type="button" onClick={async () => {
                try { await navigator.clipboard.writeText(issued.code); setMessage("Invitation code copied."); }
                catch { setError("Select and copy the code from the field."); }
              }}><Clipboard size={17} aria-hidden="true" /> Copy code</button>
              <button className="button-secondary" type="button" onClick={() => setIssued(undefined)}>Hide code</button>
            </div>
          </div>
        )}
      </section>
      <section className="panel stack">
        <h2 className="panel-heading">Active staff</h2>
        {!team.staff.length && <p className="empty-state"><Users size={22} aria-hidden="true" />No staff have joined yet.</p>}
        {team.staff.map((person) => (
          <form key={person.id + person.outlets.join(",")} className="stack border-t pt-4" onSubmit={(event) => {
            event.preventDefault();
            const assignments = new FormData(event.currentTarget).getAll("assignment");
            void update(person.id, () => call("cafe_manage_team", { c: cafe, op: "assign", target: person.id, assignments }), "Outlet access updated.");
          }}>
            <h3 className="break-all text-base font-bold">{person.email}</h3>
            <fieldset className="row">
              <legend className="subtle mb-2">Outlet access</legend>
              {active.map((outlet) => (
                <label className="row rounded-lg border px-3 py-2 text-sm" key={outlet.id}>
                  <input className="h-4 w-4 accent-primary" name="assignment" type="checkbox" value={outlet.id} defaultChecked={person.outlets.includes(outlet.id)} />
                  {outlet.name}
                </label>
              ))}
            </fieldset>
            <div className="row">
              <button className="button-secondary" disabled={Boolean(busy) || !active.length}>Save outlets</button>
              {confirmRevoke === person.id ? (
                <>
                  <button className="button-danger" type="button" disabled={Boolean(busy)} onClick={() => void update(person.id, async () => {
                    await call("cafe_revoke_staff", { p_cafe: cafe, p_user: person.id }); setConfirmRevoke("");
                  }, "Staff access revoked.")}>Confirm revoke</button>
                  <button className="button-secondary" type="button" onClick={() => setConfirmRevoke("")} disabled={Boolean(busy)}>Cancel</button>
                </>
              ) : <button className="button-danger" type="button" disabled={Boolean(busy)} onClick={() => setConfirmRevoke(person.id)}>Revoke access</button>}
            </div>
          </form>
        ))}
      </section>
      <section className="panel stack">
        <h2 className="panel-heading">Pending invitations</h2>
        {!team.invites.length && <p className="subtle">No outstanding invitations.</p>}
        {team.invites.map((invite) => (
          <div key={invite.id} className="row justify-between border-t pt-3">
            <div className="min-w-0"><p className="break-all font-bold">{invite.email}</p><p className="subtle">{outletName(invite.outlet)} · Expires {date.format(new Date(invite.expires))}</p></div>
            <button className="button-secondary" type="button" disabled={Boolean(busy)} onClick={() => void update(invite.id, async () => {
              await call("cafe_manage_team", { c: cafe, op: "cancel_invite", target: invite.id });
              if (issued?.email === invite.email) setIssued(undefined);
            }, "Invitation cancelled.")}>Cancel invitation</button>
          </div>
        ))}
      </section>
    </div>
  );
}
