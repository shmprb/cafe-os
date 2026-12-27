"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Selector } from "@astryxdesign/core/Selector";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { useToast } from "@astryxdesign/core/Toast";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { ApiError, call, callOnce, type OrderContext, type Workspace } from "@/lib/api";
import { useLive } from "@/lib/live";
import { limit } from "@/lib/validation/typed";
import { PageHeader } from "@/components/layout/page";
import { dateIST, dateTime, money, pointsText } from "@/components/loyalty/format";
import { clock, pointsNews, problemText, withOrder, type Order } from "./order";
import { OrderLines, OrderPad } from "./order-pad";
import { Freshness, useHeldFocus } from "./screen";
import s from "./orders.module.css";

const lanes = [
  { status: "received", title: "Received", next: "Start preparing", action: "start_preparing", empty: "New orders land here, from a table QR code or from you." },
  { status: "preparing", title: "Preparing", next: "Mark as ready", action: "mark_ready", empty: "Nothing in the kitchen." },
  { status: "ready", title: "Ready", next: "Mark as served", action: "mark_served", empty: "Nothing waiting to be served." },
] as const;

function waited(at: string, now: number) {
  const minutes = Math.floor((now - Date.parse(at)) / 60000);
  if (minutes < 1) return "Just in";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
  const days = Math.floor(minutes / 1440);
  return days === 1 ? "1 day" : `${days} days`;
}

/**
 * Tickets that changed column slide there, and a new one drops onto the rail once. Nothing waits for it:
 * every button works at once. Places are kept inside the board, so scrolling is not taken for a move.
 */
function useGlide(board: React.RefObject<HTMLElement | null>, orders: Order[] | undefined, isShown: boolean) {
  const before = useRef<{ width: number; places: Map<string | undefined, { x: number; y: number; width: number }> } | null>(null);
  useLayoutEffect(() => {
    const from = before.current;
    const frame = isShown && orders ? board.current?.getBoundingClientRect() : undefined;
    before.current = null;
    if (!frame) return;
    const cards = [...board.current!.querySelectorAll<HTMLElement>("article[data-order]")].map((card) => {
      const { left, top, width } = card.getBoundingClientRect();
      return { card, id: card.dataset.order, x: left - frame.left, y: top - frame.top, width };
    });
    before.current = { width: frame.width, places: new Map(cards.map(({ id, ...place }) => [id, place])) };
    if (!from || from.width !== frame.width || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const { card, id, x, y, width } of cards) {
      const start = from.places.get(id);
      // A ticket in a lane that is not on screen has no place to come from or go to.
      if (!width || start?.width === 0) continue;
      if (start && Math.abs(start.x - x) + Math.abs(start.y - y) < 2) continue;
      card.animate(
        [start ? { transform: `translate(${start.x - x}px, ${start.y - y}px)` } : { transform: "translateY(-28px) rotate(-1.5deg)", opacity: 0 }, { transform: "none", ...(start ? {} : { opacity: 1 }) }],
        { duration: 310, easing: "cubic-bezier(0.24, 1, 0.4, 1)" },
      );
    }
  }, [board, orders, isShown]);
}

function OrderTicket({ order, now, working = "", next, onUpdate, onCancel }: {
  order: Order; now: number;
  /** The change to this order that is on its way. */
  working?: string;
  next?: { label: string; action: string };
  onUpdate: (order: Order, action: string) => Promise<boolean>;
  onCancel: (order: Order) => void;
}) {
  const unpaid = order.payment === "unpaid";
  const points = pointsNews(order);
  const main = next ?? { label: "Mark as paid", action: "mark_paid" };

  return (
    <article className={s.ticket} data-order={order.id} aria-label={`${order.table ?? "Counter"}, ${order.number}`}>
      <span className={s.clip} aria-hidden="true" />
      <VStack gap={3} className={s.paper}>
        <VStack gap={0.5}>
          <HStack gap={2} hAlign="between" vAlign="center">
            <Heading level={3} type="display-2" wordBreak="break-word">{order.table ?? "Counter"}</Heading>
            <Text color="secondary" textWrap="nowrap">{waited(order.at, now)}</Text>
          </HStack>
          <Text wordBreak="break-word">{order.customer}</Text>
          <HStack gap={2} wrap="wrap">
            <Text color="secondary">{order.number}</Text>
            <Text color="secondary">{order.channel === "qr" ? "Table QR" : "Staff order"}</Text>
          </HStack>
        </VStack>
        <OrderLines lines={order.items.map((item, index) => ({ key: String(index), name: item.name, quantity: item.quantity, total: item.line_total }))} />
        {order.note && (
          <HStack gap={2} vAlign="start">
            <Badge variant="warning" label="Note" />
            <StackItem size="fill"><Text weight="semibold" wordBreak="break-word">{order.note}</Text></StackItem>
          </HStack>
        )}
        <div className={s.rule} />
        <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
          <HStack gap={2} vAlign="center">
            <Text type="large" weight="bold" hasTabularNumbers>{money(order.total)}</Text>
            {points && <Text color="secondary">{points}</Text>}
          </HStack>
          <Badge variant={unpaid ? "neutral" : "success"} label={unpaid ? "Unpaid" : "Paid"} />
        </HStack>
        <VStack gap={2}>
          <Button variant="primary" width="100%" label={main.label} data-next="" isLoading={working === main.action} isDisabled={Boolean(working) && working !== main.action} onClick={() => void onUpdate(order, main.action)} />
          {unpaid && (
            <HStack gap={2} wrap="wrap">
              {next && <Button size="sm" label="Mark as paid" isLoading={working === "mark_paid"} isDisabled={Boolean(working) && working !== "mark_paid"} onClick={() => void onUpdate(order, "mark_paid")} />}
              <Button size="sm" variant="ghost" label="Cancel order" isDisabled={Boolean(working)} onClick={() => onCancel(order)} />
            </HStack>
          )}
        </VStack>
      </VStack>
    </article>
  );
}

function CancelOrder({ order, busy, error, onConfirm, onClose }: {
  order: Order; busy: boolean; error: string; onConfirm: (reason: string) => void; onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (reason.trim()) return onConfirm(reason);
    setMissing(true);
    field.current?.focus();
  }
  return (
    <Dialog isOpen purpose={busy ? "required" : "form"} padding={6} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <form noValidate onSubmit={submit}>
        <VStack gap={4}>
          <DialogHeader title={`Cancel ${order.number}?`} subtitle={`${order.table ?? "Counter"}, ${order.customer}`} />
          <TextArea
            ref={field} label="Cancellation reason" isRequired hasAutoFocus rows={2} width="100%" value={reason} isDisabled={busy}
            status={missing ? { type: "error", message: "Say why this order is cancelled." } : undefined}
            onChange={(value) => { setReason(limit(value, 240)); setMissing(false); }}
          />
          {error && <Banner status="error" role="alert" title={error} />}
          <HStack gap={2} hAlign="end" wrap="wrap">
            <Button label="Keep order" isDisabled={busy} onClick={onClose} />
            <Button type="submit" variant="destructive" label="Confirm cancellation" isLoading={busy} />
          </HStack>
        </VStack>
      </form>
    </Dialog>
  );
}

const ANOTHER = "another";
/** Asked when a bill for this customer was entered in Checkout around the time of the order, because one meal earns once. */
function SameBill({ order, busy, error, onConfirm, onClose }: {
  order: Order; busy: boolean; error: string; onConfirm: (answer: { bill: string } | { apart: string[] }) => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState("");
  const [missing, setMissing] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const chosen = picked === ANOTHER || order.bills.some((bill) => bill.id === picked) ? picked : "";
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (chosen) return onConfirm(chosen === ANOTHER ? { apart: order.bills.map((bill) => bill.id) } : { bill: chosen });
    setMissing(true);
    list.current?.querySelector("input")?.focus();
  }
  return (
    <Dialog isOpen purpose={busy ? "required" : "form"} padding={6} width={480} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <form noValidate onSubmit={submit}>
        <VStack gap={4}>
          <DialogHeader title="Is this already entered in Checkout?" subtitle={`${order.number}, ${order.customer}, ${money(order.total)}`} />
          <div ref={list}>
            <RadioList
              label="The bill for this order" isRequired value={chosen} isDisabled={busy} onChange={(value: string) => { setPicked(value); setMissing(false); }}
              status={missing ? { type: "error", message: "Choose the bill, or say that it is not there." } : undefined}
            >
              {order.bills.map((bill) => <RadioListItem
                key={bill.id} value={bill.id} label={`Receipt ${bill.receipt}`}
                description={<Text type="supporting" color="secondary">{clock(bill.at)}. {bill.earned > 0 ? `${pointsText(bill.earned)} already added.` : "It earned no points."}</Text>}
                endContent={<Text hasTabularNumbers textWrap="nowrap">{money(bill.amount)}</Text>}
              />)}
              <RadioListItem value={ANOTHER} label="It is not there" description={<Text type="supporting" color="secondary">The order adds its own points.</Text>} />
            </RadioList>
          </div>
          {error && <Banner status="error" role="alert" title={error} />}
          <HStack gap={2} hAlign="end" wrap="wrap">
            <Button label="Not now" isDisabled={busy} onClick={onClose} />
            <Button type="submit" variant="primary" label="Mark as paid" isLoading={busy} />
          </HStack>
        </VStack>
      </form>
    </Dialog>
  );
}

/** The server keeps this many finished orders in the queue, the latest ones. */
const KEPT = 30;
function FinishedOrders({ orders, now }: { orders: Order[]; now: number }) {
  const [all, setAll] = useState(false);
  const today = dateIST(new Date(now));
  return (
    <VStack as="section" gap={3} aria-label="Finished">
      <Heading level={2}>Finished</Heading>
      <List hasDividers edge="flush">
        {(all ? orders : orders.slice(0, 6)).map((order) => (
          <ListItem
            key={order.id} data-order={order.id} align="start"
            label={<><Text weight="semibold">{order.table ?? "Counter"}</Text> <Text color="secondary">{order.customer}, <Text color="inherit" textWrap="nowrap">{order.number}</Text></Text></>}
            description={
              <VStack>
                <Text color="secondary">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}</Text>
                {order.note && <Text color="secondary">Note: {order.note}</Text>}
                {order.status === "cancelled" && <Text>Reason: {order.reason}</Text>}
              </VStack>
            }
            endContent={
              <VStack gap={1} hAlign="end">
                <HStack gap={2} vAlign="center">
                  <Text weight="semibold" hasTabularNumbers>{money(order.total)}</Text>
                  <Badge variant={order.status === "cancelled" ? "error" : "success"} label={order.status === "cancelled" ? "Cancelled" : "Paid"} />
                </HStack>
                <Text type="supporting" color="secondary"><time dateTime={order.at} suppressHydrationWarning>{dateIST(new Date(order.at)) === today ? clock(order.at) : dateTime(order.at)}</time></Text>
                {pointsNews(order) && <Text type="supporting" color="secondary">{pointsNews(order)}</Text>}
              </VStack>
            }
          />
        ))}
      </List>
      {all && orders.length >= KEPT && <Text as="p" color="secondary">Only the {KEPT} orders finished most recently are listed here.</Text>}
      {orders.length > 6 && <HStack><Button variant="ghost" label={all ? "Show fewer" : `Show all ${orders.length}`} onClick={() => setAll(!all)} /></HStack>}
    </VStack>
  );
}

export function OrdersPanel({ workspace, first }: {
  workspace: Workspace;
  /** The first outlet's queue as the server read it for this page, and when. */
  first: { orders?: Order[]; at: number };
}) {
  const cafe = workspace.cafe!;
  const activeOutlets = workspace.outlets.filter((outlet) => outlet.active);
  // Each visit to an outlet starts afresh, so what was asked for at one can never show at another.
  const [visit, setVisit] = useState({ outlet: activeOutlets[0]?.id ?? "", count: 0 });
  const [draft, setDraft] = useState(0);
  const [taking, setTaking] = useState(false);
  const [started, setStarted] = useState(false);
  const [working, setWorking] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState({ at: "", text: "" });
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [matching, setMatching] = useState("");
  const [lane, setLane] = useState<Order["status"]>("received");
  const [now, setNow] = useState(first.at);
  const { outlet } = visit;
  const here = `${outlet}/${visit.count}`;
  const board = useRef<HTMLDivElement>(null);
  const pad = useRef<HTMLDivElement>(null);
  const holdFocus = useHeldFocus();
  const showToast = useToast();
  const say = (body: string) => showToast({ body, uniqueID: "orders", autoHideDuration: 8000 });

  const live = useLive<Order[]>(outlet ? here : null, (key) => call("cafe_orders", { c: cafe.id, o: key.split("/")[0] }, 10000), { every: 4000, initial: first.orders });
  const context = useLive<OrderContext>(outlet ? here : null, (key) => call("cafe_order_context", { c: cafe.id, o: key.split("/")[0] }, 10000), { every: 60000 });
  const orders = live.data;
  useGlide(board, orders, !taking);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  function changeOutlet(next: string) {
    setVisit({ outlet: next, count: visit.count + 1 });
    setCancelling(null);
    setMatching("");
  }

  const placeOrder = (params: Record<string, unknown>) => live.act(async () => {
    const order = await callOnce<Order>("cafe_staff_order_create", params);
    live.put((list) => withOrder(list, order));
    return order;
  });

  async function updateOrder(order: Order, action: string, more: { reason?: string; bill?: string; apart?: string[] } = {}) {
    if (working[order.id]) return false;
    if (action === "mark_paid" && order.bills.length && !more.bill && !more.apart) {
      setProblem({ at: "", text: "" });
      setMatching(order.id);
      return false;
    }
    setWorking((all) => ({ ...all, [order.id]: action }));
    setProblem({ at: here, text: "" });
    try {
      const updated = await live.act(async () => {
        const saved = await call<Order>("cafe_order_update", { order_id: order.id, action, ...more });
        live.put((list) => withOrder(list, saved));
        return saved;
      });
      const points = pointsNews(updated);
      say(action === "mark_paid"
        ? `Order ${updated.number} marked as paid${updated.bill ? ` on bill ${updated.bill}. Its points were already added.` : `. ${points ? `${points} for ${updated.customer}.` : "It earned no points at the current rate."}`}`
        : action === "cancel" ? `Order ${updated.number} cancelled.` : `Order ${updated.number} is now ${updated.status}.`);
      return true;
    } catch (failure) {
      // The bill arrived after this list was read. The fresh list has it.
      if (failure instanceof ApiError && failure.code === "CHECK_BILLS") {
        await live.check();
        setMatching(order.id);
      }
      setProblem({ at: here, text: problemText(failure, `The connection dropped, so the change to order ${order.number} may or may not be saved. Look at where it is in the queue before you try again.`) });
      return false;
    } finally {
      setWorking((all) => ({ ...all, [order.id]: "" }));
    }
  }

  /** Finds what should take focus next. It is asked after every drawing until it finds it, or until focus goes elsewhere. */
  const wanted = useRef<(() => HTMLElement | null | undefined) | null>(null);
  useLayoutEffect(() => wanted.current?.()?.focus());

  function openPad() {
    setProblem({ at: "", text: "" });
    setTaking(true);
    wanted.current = () => pad.current?.querySelector("input");
  }

  function closeSent(order: Order) {
    setTaking(false);
    setDraft((count) => count + 1);
    setLane("received");
    wanted.current = () => board.current?.querySelector<HTMLElement>(`[data-order="${CSS.escape(order.id)}"] [data-next]`);
  }

  if (!activeOutlets.length) return (
    <VStack gap={8}>
      <PageHeader title="Orders" />
      <EmptyState headingLevel={2} title="No outlet to show orders for" description="You are not assigned to an open outlet. Ask the owner to add you to one." />
    </VStack>
  );

  const waiting = [...(orders ?? [])].reverse();
  const unpaid = waiting.filter((order) => order.status === "served" && order.payment === "unpaid");
  const finished = (orders ?? []).filter((order) => order.status === "cancelled" || (order.status === "served" && order.payment === "paid"));
  const received = waiting.filter((order) => order.status === "received").length;
  const matched = orders?.find((order) => order.id === matching && order.payment === "unpaid" && order.bills.length > 0);
  const problemHere = problem.at === here ? problem.text : "";
  const unloaded = !orders && live.failure ? problemText(live.failure, "The orders did not load. Check the connection.") : "";

  const ticket = (order: Order, next?: { label: string; action: string }) => <OrderTicket key={order.id} order={order} now={now} working={working[order.id]} next={next} onUpdate={updateOrder} onCancel={(entry) => { setProblem({ at: "", text: "" }); setCancelling(entry); }} />;

  const queue = (
    <VStack ref={board} gap={8}>
      <VStack gap={4}>
        <div className={s.tabs}>
          <ToggleButtonGroup label="Show orders" value={lane} onChange={(value) => { if (typeof value === "string") setLane(value as Order["status"]); }} style={{ flexWrap: "wrap" }}>
            {lanes.map((entry) => <ToggleButton key={entry.status} value={entry.status} label={`${entry.title} ${orders ? waiting.filter((order) => order.status === entry.status).length : ""}`.trim()} />)}
          </ToggleButtonGroup>
        </div>
        <div className={s.lanes}>
          {lanes.map((entry) => {
            const tickets = waiting.filter((order) => order.status === entry.status);
            return (
              <Card key={entry.status} variant="muted" padding={3} role="region" aria-label={entry.title} tabIndex={-1} data-chosen={lane === entry.status || undefined} style={{ overflow: "visible" }}>
                <VStack gap={3}>
                  <HStack hAlign="between" vAlign="center">
                    <Heading level={2}>{entry.title}</Heading>
                    {orders && <Text color="secondary" hasTabularNumbers>{tickets.length}</Text>}
                  </HStack>
                  <div className={s.rail} />
                  {tickets.length > 0 && <Grid className={s.hung} columns={{ minWidth: 200 }} gap={3} align="start">{tickets.map((order) => ticket(order, { label: entry.next, action: entry.action }))}</Grid>}
                  {orders && !tickets.length && <Text as="p" color="secondary">{entry.empty}</Text>}
                  {!orders && !live.failure && <Spinner label="Loading orders" />}
                </VStack>
              </Card>
            );
          })}
        </div>
      </VStack>
      {unpaid.length > 0 && (
        <VStack as="section" gap={3} aria-label="Served, not paid">
          <HStack gap={2} vAlign="center"><Heading level={2}>Served, not paid</Heading><Text color="secondary" hasTabularNumbers>{unpaid.length}</Text></HStack>
          <Grid columns={{ minWidth: 220, max: 3 }} gap={4} align="start">{unpaid.map((order) => ticket(order))}</Grid>
        </VStack>
      )}
      {finished.length > 0 && <FinishedOrders orders={finished} now={now} />}
    </VStack>
  );

  return (
    <div onFocus={(event) => { wanted.current = null; holdFocus(event); }}>
      <VStack gap={6}>
        <VStack gap={1}>
          <PageHeader title={taking ? "New order" : "Orders"}>
            <HStack gap={3} vAlign="end" wrap="wrap">
              {activeOutlets.length > 1
                ? <Selector label="Outlet" width={200} value={outlet} options={activeOutlets.map((item) => ({ value: item.id, label: item.name }))} onChange={(value) => { if (value && value !== outlet) changeOutlet(value); }} />
                : <HStack vAlign="center" style={{ alignSelf: "center" }}><Text weight="semibold">{activeOutlets[0].name}</Text></HStack>}
              {taking
                ? <Button data-next="" label="Back to queue" icon={<Icon icon={ArrowLeft} />} endContent={received > 0 ? <Badge label={String(received)} aria-label={`${received} waiting in Received`} /> : undefined} onClick={() => setTaking(false)} />
                : <Button data-next="" variant="primary" label={started ? "Continue new order" : "New order"} icon={<Icon icon={Plus} />} onClick={openPad} />}
            </HStack>
          </PageHeader>
          <Freshness live={live} ended="You no longer have access to this outlet. Ask the owner to add you again." />
        </VStack>
        {problemHere && !cancelling && !matched && (
          <Banner
            status="error" role="alert" title={problemHere}
            endContent={<Button size="sm" variant="ghost" label="Close" onClick={() => setProblem({ at: "", text: "" })} />}
          />
        )}
        {unloaded && !taking && <Banner status="error" role="alert" title={unloaded} endContent={<Button size="sm" label="Try again" onClick={() => void live.check()} />} />}
        {!taking && queue}
        {/* The draft stays while staff look at the queue, and goes once it is sent or the outlet changes. */}
        {(taking || started) && (
          <div ref={pad} hidden={!taking}>
            <OrderPad key={`${here}/${draft}`} cafe={cafe.id} outlet={outlet} context={context} place={placeOrder} say={say} onStarted={setStarted} onSent={closeSent} />
          </div>
        )}
        {cancelling && (
          <CancelOrder
            key={cancelling.id} order={cancelling} error={problemHere} busy={working[cancelling.id] === "cancel"} onClose={() => { setProblem({ at: "", text: "" }); setCancelling(null); }}
            onConfirm={(reason) => void updateOrder(cancelling, "cancel", { reason }).then((done) => { if (done) setCancelling(null); })}
          />
        )}
        {matched && (
          <SameBill
            key={matched.id} order={matched} error={problemHere} busy={working[matched.id] === "mark_paid"} onClose={() => { setProblem({ at: "", text: "" }); setMatching(""); }}
            onConfirm={(answer) => void updateOrder(matched, "mark_paid", answer).then((done) => { if (done) setMatching(""); })}
          />
        )}
        <VisuallyHidden role="status">{received ? `${received} ${received === 1 ? "order" : "orders"} waiting in Received` : ""}</VisuallyHidden>
      </VStack>
    </div>
  );
}
