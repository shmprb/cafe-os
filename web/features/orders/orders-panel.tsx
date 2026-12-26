"use client";

import { useEffect, useState } from "react";
import { call, type CafeOrder, type Customer, type OrderContext, type Workspace } from "@/lib/api";
import { Notice } from "@/components/loyalty/ui";
import { dateTime, money, phoneNumber } from "@/components/loyalty/format";
import "./orders.css";

const statusLabel: Record<CafeOrder["status"], string> = {
  received: "Received",
  preparing: "Preparing",
  ready: "Ready",
  served: "Served",
  cancelled: "Cancelled",
};

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export function OrdersPanel({ workspace }: { workspace: Workspace }) {
  const cafe = workspace.cafe!;
  const activeOutlets = workspace.outlets.filter((outlet) => outlet.active);
  const [outlet, setOutlet] = useState(activeOutlets[0]?.id ?? "");
  const [context, setContext] = useState<OrderContext | null>(null);
  const [orders, setOrders] = useState<CafeOrder[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [tableId, setTableId] = useState("");
  const [phone, setPhone] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [searched, setSearched] = useState(false);
  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [cancelling, setCancelling] = useState<{ id: string; reason: string } | null>(null);

  useEffect(() => {
    if (!outlet) return;
    let stopped = false;
    (async () => {
      try {
        const [freshContext, freshOrders] = await Promise.all([
          call<OrderContext>("cafe_order_context", { c: cafe.id, o: outlet }),
          call<CafeOrder[]>("cafe_orders", { c: cafe.id, o: outlet }),
        ]);
        if (!stopped) {
          setContext(freshContext);
          setOrders(freshOrders);
        }
      } catch (failure) {
        if (!stopped) setError(errorText(failure));
      }
    })();
    const timer = setInterval(async () => {
      try {
        const freshOrders = await call<CafeOrder[]>("cafe_orders", { c: cafe.id, o: outlet });
        if (!stopped) setOrders(freshOrders);
      } catch {
        // Keep the current queue if one poll is interrupted.
      }
    }, 4000);
    return () => { stopped = true; clearInterval(timer); };
  }, [cafe.id, outlet]);

  async function refreshOrders() {
    try {
      setOrders(await call<CafeOrder[]>("cafe_orders", { c: cafe.id, o: outlet }));
    } catch {
      // The next poll will refresh the queue.
    }
  }

  async function findCustomer() {
    if (busy) return;
    const number = phoneNumber(phone);
    if (!number) { setError("Enter a valid 10-digit Indian mobile number."); return; }
    setBusy("find");
    setError("");
    setStatus("");
    setInviteCode("");
    try {
      const found = await call<Customer | null>("cafe_find_loyalty_customer", { p_cafe: cafe.id, p_outlet: outlet, p_phone: number });
      setCustomer(found);
      setSearched(true);
      if (found) { setRegisterName(""); setRegisterEmail(""); setConsent(false); }
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy("");
    }
  }

  async function registerCustomer() {
    if (busy) return;
    const number = phoneNumber(phone);
    if (!number || !registerName.trim() || !consent) { setError("Enter a name and confirm the customer agreed to join."); return; }
    setBusy("register");
    setError("");
    try {
      const created = await call<Customer>("cafe_register_loyalty_customer", {
        p_cafe: cafe.id, p_outlet: outlet, p_phone: number, p_name: registerName.trim(), agree: true,
        ...(registerEmail.trim() ? { email_address: registerEmail.trim() } : {}),
      });
      setCustomer(created);
      setSearched(false);
      setInviteCode(created.code ?? "");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy("");
    }
  }

  function changeOutlet(next: string) {
    setOutlet(next);
    setContext(null);
    setOrders([]);
    setCart({});
    setTableId("");
    setCustomer(null);
    setPhone("");
    setSearched(false);
    setInviteCode("");
    setError("");
    setStatus("");
    setCancelling(null);
  }

  function change(itemId: string, delta: number) {
    setCart((current) => {
      const next = Math.max(0, Math.min(20, (current[itemId] ?? 0) + delta));
      const copy = { ...current };
      if (next === 0) delete copy[itemId];
      else copy[itemId] = next;
      return copy;
    });
  }

  const menu = context?.menu ?? [];
  const lines = menu.filter((item) => (cart[item.id] ?? 0) > 0).map((item) => ({ ...item, quantity: cart[item.id] }));
  const total = lines.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const categories = [...new Set(menu.map((item) => item.category))];

  async function placeOrder() {
    if (busy) return;
    if (!customer) { setError("Find or register the customer first."); return; }
    if (!lines.length) { setError("Add at least one menu item."); return; }
    setBusy("place");
    setError("");
    setStatus("");
    try {
      const created = await call<CafeOrder>("cafe_staff_order_create", {
        c: cafe.id, o: outlet, table_id: tableId || null, customer: customer.id,
        items: lines.map((item) => ({ id: item.id, quantity: item.quantity })), note: note.trim() || null,
      });
      setStatus(`Order ${created.number} sent for ${customer.name}. Total ${money(created.total)} to pay at the counter.`);
      setCart({});
      setNote("");
      setCustomer(null);
      setPhone("");
      setSearched(false);
      setInviteCode("");
      await refreshOrders();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy("");
    }
  }

  async function updateOrder(order: CafeOrder, action: string, reason: string | null = null) {
    if (busy) return;
    setBusy(order.id + action);
    setError("");
    setStatus("");
    try {
      const updated = await call<CafeOrder>("cafe_order_update", { order_id: order.id, action, reason });
      setCancelling(null);
      setStatus(action === "mark_paid"
        ? `Order ${updated.number} marked paid. ${updated.earned > 0 ? `${updated.earned} points added to ${updated.customer}.` : "No points at the current earning rate."}`
        : action === "cancel" ? `Order ${updated.number} cancelled.` : `Order ${updated.number} is now ${statusLabel[updated.status].toLowerCase()}.`);
      await refreshOrders();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy("");
    }
  }

  if (!activeOutlets.length) return <Notice>No active checkout outlet is assigned to your account.</Notice>;

  return (
    <div className="stack">
      {status && <p className="notice" role="status">{status}</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <div className="row items-end justify-between">
        <label className="field">Outlet<select className="control" value={outlet} onChange={(event) => changeOutlet(event.target.value)}>{activeOutlets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button className="button-secondary" type="button" onClick={() => void refreshOrders()}>Refresh queue</button>
      </div>
      <div className="order-grid">
        <section className="panel stack">
          <div><h2 className="panel-heading">New order for a customer</h2><p className="page-subtitle">Find or register the customer, choose the table and items, then send the order to the counter queue.</p></div>
          <div className="order-form-grid">
            <label className="field">Customer mobile number<input className="control" type="tel" inputMode="tel" value={phone} onChange={(event) => { setPhone(event.target.value); setCustomer(null); setSearched(false); setInviteCode(""); }} placeholder="+91 98765 43210" /></label>
            <div className="row items-end">
              <button className="button-secondary" type="button" disabled={Boolean(busy)} onClick={() => void findCustomer()}>{busy === "find" ? "Searching…" : "Find customer"}</button>
            </div>
          </div>
          {customer && <div className="notice"><strong>{customer.name}</strong> · mobile ending {customer.last4} · {customer.linked ? "Portal linked" : "Portal not linked"} · {customer.available.toLocaleString("en-IN")} available points</div>}
          {inviteCode && <div className="notice"><strong>Portal invitation code:</strong> <span className="font-mono">{inviteCode}</span> (expires in 15 minutes; share with the customer).</div>}
          {searched && !customer && (
            <div className="stack border-t pt-4">
              <h3 className="panel-heading">Register this customer</h3>
              <div className="order-form-grid">
                <label className="field">Customer name<input className="control" value={registerName} onChange={(event) => setRegisterName(event.target.value)} maxLength={100} /></label>
                <label className="field">Email for portal <small>Optional</small><input className="control" type="email" value={registerEmail} onChange={(event) => setRegisterEmail(event.target.value)} maxLength={254} /></label>
              </div>
              <label className="row"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> The customer agreed to join the loyalty program.</label>
              <div><button className="button-secondary" type="button" disabled={Boolean(busy)} onClick={() => void registerCustomer()}>{busy === "register" ? "Registering…" : "Register customer"}</button></div>
            </div>
          )}
          <label className="field">Table <select className="control" value={tableId} onChange={(event) => setTableId(event.target.value)}><option value="">Counter / takeaway</option>{(context?.tables ?? []).map((table) => <option key={table.id} value={table.id}>{table.label}</option>)}</select></label>
          {!context && <p role="status" className="subtle">Loading menu…</p>}
          {context && !menu.length && <p className="notice">No active menu items. Add items in Menu first.</p>}
          {categories.map((category) => (
            <div className="stack" key={category}>
              <h3>{category}</h3>
              <div className="loyal-stack order-items">
                {menu.filter((item) => item.category === category).map((item) => (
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
          <label className="field">Kitchen note <small>Optional</small><input className="control" value={note} onChange={(event) => setNote(event.target.value)} maxLength={240} placeholder="Less sugar, no onion…" /></label>
          <div className="order-total"><span>{lines.reduce((sum, item) => sum + item.quantity, 0)} item(s)</span><span>{money(total)}</span></div>
          <button className="button" type="button" disabled={Boolean(busy) || !customer || !lines.length} onClick={() => void placeOrder()}>{busy === "place" ? "Sending order…" : "Send order to counter"}</button>
        </section>

        <section className="panel stack">
          <div className="row justify-between"><div><h2 className="panel-heading">Order queue</h2><p className="page-subtitle">New table orders appear automatically. Pay at the counter and mark paid when money is received.</p></div><span className="pill">{orders.filter((order) => order.status !== "served" && order.status !== "cancelled").length} active</span></div>
          {!orders.length && <p className="empty-state">No orders for this outlet yet.</p>}
          {orders.map((order) => {
            const working = busy.startsWith(order.id);
            const closed = order.status === "cancelled";
            return (
              <article className="order-card" key={order.id}>
                <div className="order-card-head">
                  <h3>{order.number} · {order.table ?? "Counter"}</h3>
                  <div className="row">
                    <span className="order-pill">{statusLabel[order.status]}</span>
                    <span className={`order-pill ${order.payment === "paid" ? "order-pill--paid" : "order-pill--unpaid"}`}>{order.payment === "paid" ? "Paid" : "Unpaid"}</span>
                  </div>
                </div>
                <p className="order-meta">{order.customer} · {order.channel === "qr" ? "Table QR" : "Staff order"} · {dateTime(order.at)} · {money(order.total)}</p>
                <ul className="order-lines">{order.items.map((item) => <li key={item.name}>{item.quantity} × {item.name} — {money(item.line_total)}</li>)}</ul>
                {order.note && <p className="order-meta">Note: {order.note}</p>}
                {order.payment === "paid" && <p className="order-meta">Paid at counter{order.earned > 0 ? ` · ${order.earned} points added` : ""}.</p>}
                {closed && <p className="order-meta">Cancelled: {order.reason}</p>}
                {!closed && (
                  <div className="order-actions">
                    {order.status === "received" && <button className="button-secondary" type="button" disabled={working} onClick={() => void updateOrder(order, "start_preparing")}>Start preparing</button>}
                    {order.status === "preparing" && <button className="button-secondary" type="button" disabled={working} onClick={() => void updateOrder(order, "mark_ready")}>Mark ready</button>}
                    {order.status === "ready" && <button className="button-secondary" type="button" disabled={working} onClick={() => void updateOrder(order, "mark_served")}>Mark served</button>}
                    {order.payment === "unpaid" && <button className="button" type="button" disabled={working} onClick={() => void updateOrder(order, "mark_paid")}>Mark paid at counter</button>}
                    {order.payment === "unpaid" && <button className="button-secondary" type="button" disabled={working} onClick={() => setCancelling({ id: order.id, reason: "" })}>Cancel order</button>}
                  </div>
                )}
                {cancelling?.id === order.id && (
                  <form className="stack" onSubmit={(event) => { event.preventDefault(); void updateOrder(order, "cancel", cancelling.reason); }}>
                    <label className="field">Cancellation reason<input className="control" value={cancelling.reason} onChange={(event) => setCancelling({ id: order.id, reason: event.target.value })} maxLength={240} required /></label>
                    <div className="row"><button className="button-secondary" type="submit" disabled={working}>Confirm cancel</button><button className="button-secondary" type="button" disabled={working} onClick={() => setCancelling(null)}>Keep order</button></div>
                  </form>
                )}
              </article>
            );
          })}
        </section>
      </div>
    </div>
  );
}
