"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Coffee, Gift, Plus } from "lucide-react";
import { call, type Reward } from "@/lib/api";
import { RewardFields, rewardParams } from "./reward-fields";

const rupee = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });

export function RewardPanel({ cafe, rewards, rate }: { cafe: string; rewards: Reward[]; rate: number }) {
  const [editing, setEditing] = useState<Reward | null>();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  async function save(op: string, params: Record<string, unknown>, label: string) {
    if (pending) return;
    setPending(true);
    setStatus("");
    setError("");
    try {
      await call(op, params);
      setStatus(label);
      setEditing(undefined);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    } finally {
      setPending(false);
    }
  }

  function saveReward(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save("cafe_reward", rewardParams(cafe, new FormData(event.currentTarget), editing ?? undefined), editing ? "Reward updated." : "Reward added.");
  }

  return (
    <div className="stack">
      {status && <p className="notice" role="status">{status}</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <section className="panel">
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          void save("cafe_set_earn_rate", { p_cafe: cafe, p_rate: Number(new FormData(event.currentTarget).get("rate")) }, "Earn rate saved.");
        }}>
          <div><h2 className="panel-heading">Earn rate</h2><p className="page-subtitle">Points earned today become available tomorrow.</p></div>
          <div className="row items-end">
            <label className="field">Points per ₹100 before GST<input className="control max-w-48" name="rate" type="number" min={0} max={30} step={1} key={rate} defaultValue={rate} required /></label>
            <button className="button-secondary" disabled={pending}>Save rate</button>
          </div>
        </form>
      </section>
      <div className="row justify-between">
        <div><h2 className="panel-heading">Reward menu</h2><p className="page-subtitle">Customers can redeem one reward per bill when they meet its minimum eligible spend.</p></div>
        <button className="button" disabled={pending} onClick={() => { setError(""); setEditing(null); }}><Plus size={17} aria-hidden="true" />Add reward</button>
      </div>
      {editing !== undefined && (
        <form className="panel stack" key={editing?.id ?? "new"} onSubmit={saveReward}>
          <h3 className="panel-heading">{editing ? "Edit reward" : "Add a reward"}</h3>
          <RewardFields reward={editing ?? undefined} />
          <div className="row"><button className="button" disabled={pending}>{pending ? "Saving…" : "Save reward"}</button><button className="button-secondary" type="button" onClick={() => setEditing(undefined)} disabled={pending}>Cancel</button></div>
        </form>
      )}
      {!rewards.length && <div className="panel empty-state"><Gift size={24} aria-hidden="true" />No rewards have been added.</div>}
      <div className="form-grid">
        {rewards.map((reward) => (
          <article className="panel stack" key={reward.id}>
            <div className="row justify-between"><span className="pill pill-gold"><Coffee size={16} aria-hidden="true" />{reward.cost.toLocaleString("en-IN")} points</span><span className={reward.active ? "pill" : "pill pill-quiet"}>{reward.active ? "Active" : "Paused"}</span></div>
            <div><h3 className="panel-heading">{reward.item}</h3><p className="page-subtitle">{reward.size} · {rupee.format(reward.minimum / 100)} minimum eligible bill</p></div>
            <div className="row">
              <button className="button-secondary" aria-label={"Edit " + reward.item} type="button" disabled={pending} onClick={() => { setError(""); setEditing(reward); }}>Edit</button>
              <button className="button-secondary" aria-label={(reward.active ? "Pause " : "Resume ") + reward.item} type="button" disabled={pending} onClick={() => void save("cafe_reward", { c: cafe, op: reward.active ? "pause" : "resume", target: reward.id }, reward.active ? "Reward paused." : "Reward resumed.")}>{reward.active ? "Pause" : "Resume"}</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
