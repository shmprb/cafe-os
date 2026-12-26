"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Coffee, ReceiptText, ShoppingBag } from "lucide-react";
import { call, type CafeOrder, type TableOrder } from "@/lib/api";
import { FlowHeader, Notice, PanelTitle } from "@/components/loyalty/ui";
import { money } from "@/components/loyalty/format";
import "./orders.css";

const statusLabel: Record<CafeOrder["status"], string> = {
  received: "Received",
  preparing: "Preparing",
  ready: "Ready",
  served: "Served",
  cancelled: "Cancelled",
};

function OrderCard({ order }: { order: CafeOrder }) {
  return (
    <article className="loyal-panel order-card">
      <div className="order-card-head">
        <h3>{order.number} · {money(order.total)}</h3>
        <div className="row">
          <span className={`order-pill ${order.payment === "paid" ? "order-pill--paid" : "order-pill--unpaid"}`}>{order.payment === "paid" ? "Paid" : "Pay at counter"}</span>
          <span className="order-pill">{statusLabel[order.status]}</span>
        </div>
      </div>
      <ul className="order-lines">{order.items.map((item) => <li key={item.name}>{item.quantity} × {item.name}</li>)}</ul>
      {order.note && <p className="order-meta">Note: {order.note}</p>}
      {order.payment === "paid" && order.earned > 0 && <p className="order-meta">{order.earned} points added — available tomorrow.</p>}
    </article>
  );
}

export function TableOrderPage({ token, initial }: { token: string; initial: TableOrder }) {
  const [ctx, setCtx] = useState(initial);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh(silent = false) {
    try {
      const fresh = await call<TableOrder>("cafe_order_table", { p_token: token });
      setCtx(fresh);
    } catch (failure) {
      if (!silent) setError(failure instanceof Error ? failure.message : "Could not refresh your table orders. Try again.");
    }
  }

  useEffect(() => {
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const fresh = await call<TableOrder>("cafe_order_table", { p_token: token });
        if (!stopped) setCtx(fresh);
      } catch {
        // Keep showing the last loaded menu and orders if a poll is interrupted.
      }
    }, 5000);
    return () => { stopped = true; clearInterval(timer); };
  }, [token]);

  function change(itemId: string, delta: number) {
    setError("");
    setCart((current) => {
      const next = Math.max(0, Math.min(20, (current[itemId] ?? 0) + delta));
      const copy = { ...current };
      if (next === 0) delete copy[itemId];
      else copy[itemId] = next;
      return copy;
    });
  }

  const lines = ctx.menu.filter((item) => (cart[item.id] ?? 0) > 0).map((item) => ({ ...item, quantity: cart[item.id] }));
  const total = lines.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const categories = [...new Set(ctx.menu.map((item) => item.category))];

  async function placeOrder() {
    if (pending) return;
    const items = Object.entries(cart).filter(([, quantity]) => quantity > 0).map(([id, quantity]) => ({ id, quantity }));
    if (!items.length) { setError("Add at least one item before placing your order."); return; }
    setPending(true);
    setError("");
    setNotice("");
    try {
      const placed = await call<CafeOrder>("cafe_order_place", { p_token: token, p_items: items, p_note: note.trim() || null });
      setNotice(`Order ${placed.number} sent to ${ctx.cafe.name}. Pay at the counter when you finish.`);
      setCart({});
      setNote("");
      await refresh(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not send the order. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="loyal-view order-page">
      <FlowHeader title="Order at your table" description={`${ctx.cafe.name} · ${ctx.outlet.name} · ${ctx.table.label}`}>
        <Link className="loyal-btn-alt" href="/my">My loyalty</Link>
      </FlowHeader>
      {notice && <Notice tone="good">{notice}</Notice>}
      {error && <Notice>{error}</Notice>}
      <div className="loyal-layout">
        <div className="loyal-stack">
          <section className="loyal-panel">
            <PanelTitle icon={Coffee} title="Menu">Choose items and send your order. Pay at the counter after your order is prepared.</PanelTitle>
            {!ctx.menu.length && <p className="loyal-muted">No menu items are available right now. Ask café staff for help.</p>}
            {categories.map((category) => (
              <div className="stack" key={category}>
                <h3>{category}</h3>
                <div className="loyal-stack">
                  {ctx.menu.filter((item) => item.category === category).map((item) => (
                    <div className="order-item" key={item.id}>
                      <div><strong>{item.name}</strong><small>{item.description || category} · {money(item.price)}</small></div>
                      <div className="order-qty">
                        {(cart[item.id] ?? 0) > 0 && <button type="button" aria-label={`Remove ${item.name}`} onClick={() => change(item.id, -1)}>−</button>}
                        {(cart[item.id] ?? 0) > 0 && <span aria-label={`${item.name} quantity`}>{cart[item.id]}</span>}
                        <button type="button" aria-label={`Add ${item.name}`} onClick={() => change(item.id, 1)}>+</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>
          {ctx.orders.length > 0 && (
            <section className="loyal-panel">
              <PanelTitle icon={ReceiptText} title="Your table orders">Status updates appear here. Refresh or wait a few seconds.</PanelTitle>
              <div className="loyal-stack">
                {ctx.orders.map((order) => <OrderCard key={order.id} order={order} />)}
              </div>
            </section>
          )}
        </div>
        <aside className="loyal-stack">
          <section className="loyal-panel loyal-form">
            <PanelTitle icon={ShoppingBag} title="Your order">{ctx.customer.name} · {ctx.table.label}</PanelTitle>
            {!lines.length && <p className="loyal-muted">Your order is empty. Add items from the menu.</p>}
            {lines.map((item) => (
              <div className="order-total" key={item.id}>
                <span>{item.quantity} × {item.name}</span>
                <span>{money(item.price * item.quantity)}</span>
              </div>
            ))}
            {lines.length > 0 && <div className="order-total"><span>Total to pay at counter</span><span>{money(total)}</span></div>}
            <label className="loyal-field">Note for the café <small>Optional</small><input className="loyal-input" value={note} onChange={(event) => setNote(event.target.value)} maxLength={240} placeholder="Less sugar, no onion…" /></label>
            <button className="loyal-btn" type="button" disabled={pending || !lines.length} onClick={() => void placeOrder()}>{pending ? "Sending order…" : "Place order · pay at counter"}</button>
            <p className="loyal-muted">Points are added to your account when café staff mark the order paid. One order earns on its paid total.</p>
          </section>
          <button className="loyal-btn-alt" type="button" onClick={() => void refresh()}>Refresh order status</button>
        </aside>
      </div>
    </div>
  );
}
