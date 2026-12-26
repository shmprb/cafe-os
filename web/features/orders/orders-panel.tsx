"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Minus, Plus } from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, Stack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { useToast } from "@astryxdesign/core/Toast";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { call, type CafeOrder, type Customer, type MenuItem, type OrderContext, type Workspace } from "@/lib/api";
import { PageHeader, PageSection } from "@/components/layout/page";
import { dateIST, dateTime, money, phoneNumber } from "@/components/loyalty/format";
import s from "./orders.module.css";

type Field = "phone" | "name" | "email" | "consent";
const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const lanes = [
  { status: "received", title: "Received", next: "Start preparing", action: "start_preparing", empty: "New orders land here, from a table QR code or from you." },
  { status: "preparing", title: "Preparing", next: "Mark as ready", action: "mark_ready", empty: "Nothing in the kitchen." },
  { status: "ready", title: "Ready", next: "Mark as served", action: "mark_served", empty: "Nothing waiting to be served." },
] as const;

const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const count = (value: number) => value.toLocaleString("en-IN");

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "That did not work. Check the connection and try again.";
}

function waited(at: string, now: number) {
  const minutes = Math.floor((now - Date.parse(at)) / 60000);
  if (minutes < 1) return "Just in";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
  const days = Math.floor(minutes / 1440);
  return days === 1 ? "1 day" : `${days} days`;
}

/** Where every order card sits, so a card can travel from its old place to its new one. */
function positions(board: HTMLElement | null) {
  if (!board) return null;
  return new Map([...board.querySelectorAll<HTMLElement>("article[data-order]")].map((card) => [card.dataset.order, card.getBoundingClientRect()]));
}

type Lines = { key: string; name: string; quantity: number; total: number }[];
function OrderLines({ lines, onLess }: { lines: Lines; onLess?: (id: string) => void }) {
  return (
    <List density="compact" edge="flush" aria-label="Items">
      {lines.map((line) => (
        <ListItem
          key={line.key}
          label={<HStack gap={3} vAlign="center"><Text type="large" weight="bold" hasTabularNumbers>{line.quantity}</Text><Text wordBreak="break-word">{line.name}</Text></HStack>}
          endContent={
            <HStack gap={2} vAlign="center">
              <Text color="secondary" hasTabularNumbers>{money(line.total)}</Text>
              {onLess && <IconButton size="sm" variant="ghost" label={`Take one ${line.name} off`} icon={<Icon icon={Minus} />} onClick={() => onLess(line.key)} />}
            </HStack>
          }
        />
      ))}
    </List>
  );
}

function OrderTicket({ order, now, busy, next, onUpdate, onCancel }: {
  order: CafeOrder; now: number; busy: string;
  next?: { label: string; action: string };
  onUpdate: (order: CafeOrder, action: string) => Promise<boolean>;
  onCancel: (order: CafeOrder) => void;
}) {
  const working = busy.startsWith(order.id);
  const unpaid = order.payment === "unpaid";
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
          <Text>{order.customer}</Text>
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
            {order.earned > 0 && <Text color="secondary">{count(order.earned)} points added</Text>}
          </HStack>
          <Badge variant={unpaid ? "neutral" : "success"} label={unpaid ? "Unpaid" : "Paid"} />
        </HStack>
        <VStack gap={2}>
          <Button variant="primary" width="100%" label={main.label} data-next="" isLoading={busy === order.id + main.action} isDisabled={working && busy !== order.id + main.action} onClick={() => void onUpdate(order, main.action)} />
          {unpaid && (
            <HStack gap={2} wrap="wrap">
              {next && <Button size="sm" label="Mark as paid" isLoading={busy === order.id + "mark_paid"} isDisabled={working && busy !== order.id + "mark_paid"} onClick={() => void onUpdate(order, "mark_paid")} />}
              <Button size="sm" variant="ghost" label="Cancel order" isDisabled={working} onClick={() => onCancel(order)} />
            </HStack>
          )}
        </VStack>
      </VStack>
    </article>
  );
}

function CancelOrder({ order, busy, error, onConfirm, onClose }: {
  order: CafeOrder; busy: boolean; error: string; onConfirm: (reason: string) => void; onClose: () => void;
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
            ref={field} label="Cancellation reason" isRequired hasAutoFocus rows={2} width="100%" value={reason} htmlMaxLength={240} isDisabled={busy}
            status={missing ? { type: "error", message: "Say why this order is cancelled." } : undefined}
            onChange={(value) => { setReason(value.slice(0, 240)); setMissing(false); }}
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

function FinishedOrders({ orders, now }: { orders: CafeOrder[]; now: number }) {
  const [all, setAll] = useState(false);
  const today = dateIST(new Date(now));
  return (
    <VStack as="section" gap={3} aria-label="Finished">
      <Heading level={2}>Finished</Heading>
      <List hasDividers edge="flush">
        {(all ? orders : orders.slice(0, 6)).map((order) => (
          <ListItem
            key={order.id} data-order={order.id} align="start"
            label={<><Text weight="semibold">{order.table ?? "Counter"}</Text> <Text color="secondary">{order.customer}, {order.number}</Text></>}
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
                <Text type="supporting" color="secondary">{dateIST(new Date(order.at)) === today ? clock.format(new Date(order.at)) : dateTime(order.at)}</Text>
                {order.earned > 0 && <Text type="supporting" color="secondary">{count(order.earned)} points added</Text>}
              </VStack>
            }
          />
        ))}
      </List>
      {orders.length > 6 && <HStack><Button variant="ghost" label={all ? "Show fewer" : `Show all ${orders.length} from the last 30 days`} onClick={() => setAll(!all)} /></HStack>}
    </VStack>
  );
}

function MenuRow({ item, quantity, full, onChange }: { item: MenuItem; quantity: number; full: boolean; onChange: (delta: number) => void }) {
  const add = useRef<HTMLButtonElement>(null);
  return (
    <ListItem
      interactiveRef={add} isSelected={quantity > 0}
      label={<Text weight="semibold">{item.name}</Text>}
      description={<Text type="supporting" color="secondary">{money(item.price)}{item.description && `, ${item.description}`}</Text>}
      endContent={
        <HStack gap={2} vAlign="center">
          {quantity > 0 && <>
            <IconButton label={`Remove ${item.name}`} icon={<Icon icon={Minus} />} onClick={() => onChange(-1)} />
            <Text weight="semibold" hasTabularNumbers aria-label={`${quantity} in the order`}>{quantity}</Text>
          </>}
          <IconButton ref={add} label={`Add ${item.name}, ${money(item.price)}`} icon={<Icon icon={Plus} />} isDisabled={quantity === 20 || (full && !quantity)} onClick={() => onChange(1)} />
        </HStack>
      }
    />
  );
}

export function OrdersPanel({ workspace }: { workspace: Workspace }) {
  const cafe = workspace.cafe!;
  const activeOutlets = workspace.outlets.filter((outlet) => outlet.active);
  const [outlet, setOutlet] = useState(activeOutlets[0]?.id ?? "");
  const [context, setContext] = useState<OrderContext | null>(null);
  const [orders, setOrders] = useState<CafeOrder[] | null>(null);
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
  const [problems, setProblems] = useState<Partial<Record<Field, string>>>({});
  const [cancelling, setCancelling] = useState<CafeOrder | null>(null);
  const [taking, setTaking] = useState(false);
  const [category, setCategory] = useState("");
  const [lane, setLane] = useState<CafeOrder["status"]>("received");
  const [stale, setStale] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(0);
  const board = useRef<HTMLElement>(null);
  const acted = useRef("");
  const before = useRef<ReturnType<typeof positions>>(null);
  const queueShown = useRef(false);
  const phoneField = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const consentField = useRef<HTMLInputElement>(null);
  const stacked = useMediaQuery("(max-width: 1023px)");
  const showToast = useToast();
  const say = (body: string) => showToast({ body, uniqueID: "orders", autoHideDuration: 8000 });

  /** Marks the fields that need attention and moves to the first one. */
  function flag(found: Partial<Record<Field, string>>) {
    setProblems(found);
    const fields = [["phone", phoneField], ["name", nameField], ["email", emailField], ["consent", consentField]] as const;
    const first = fields.find(([field]) => found[field]);
    first?.[1].current?.focus();
    return Boolean(first);
  }
  const settle = (field: Field) => setProblems((current) => ({ ...current, [field]: undefined }));
  const fieldStatus = (field: Field) => problems[field] ? { type: "error" as const, message: problems[field] } : undefined;

  function showOrders(next: CafeOrder[]) {
    before.current = queueShown.current ? positions(board.current) : null;
    queueShown.current = true;
    setOrders(next);
    setNow(Date.now());
    setStale(false);
  }

  // Tickets that changed column slide there. Nothing waits for the glide: every button works at once.
  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    if (!from || !board.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const card of board.current.querySelectorAll<HTMLElement>("article[data-order]")) {
      const start = from.get(card.dataset.order);
      const end = card.getBoundingClientRect();
      if (!start) {
        // A new ticket drops onto the rail, once.
        card.animate([{ transform: "translateY(-28px) rotate(-1.5deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 310, easing: "cubic-bezier(0.24, 1, 0.4, 1)" });
        continue;
      }
      const x = start.left - end.left;
      const y = start.top - end.top;
      if (Math.abs(x) + Math.abs(y) < 2) continue;
      card.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 310, easing: "cubic-bezier(0.24, 1, 0.4, 1)" });
    }
  }, [orders]);

  // A moved order keeps the keyboard: its next action takes focus in the new lane.
  useEffect(() => {
    if (!acted.current || !board.current) return;
    const ticket = [...board.current.querySelectorAll<HTMLElement>("[data-order]")].find((entry) => entry.dataset.order === acted.current);
    acted.current = "";
    if (document.activeElement === document.body) ticket?.querySelector<HTMLElement>("[data-next]")?.focus({ preventScroll: true });
  }, [orders]);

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
          setLoadError("");
          showOrders(freshOrders);
        }
      } catch (failure) {
        if (!stopped) setLoadError(errorText(failure));
      }
    })();
    const timer = setInterval(async () => {
      try {
        const freshOrders = await call<CafeOrder[]>("cafe_orders", { c: cafe.id, o: outlet });
        if (!stopped) showOrders(freshOrders);
      } catch {
        // Keep the current queue if one poll is interrupted.
        if (!stopped) setStale(true);
      }
    }, 4000);
    return () => { stopped = true; clearInterval(timer); };
  }, [cafe.id, outlet, attempt]);

  async function refreshOrders() {
    try {
      showOrders(await call<CafeOrder[]>("cafe_orders", { c: cafe.id, o: outlet }));
    } catch {
      // The next poll will refresh the queue.
      setStale(true);
    }
  }

  async function findCustomer() {
    if (busy) return;
    const number = phoneNumber(phone);
    if (flag(number ? {} : { phone: "Enter a 10-digit Indian mobile number." }) || !number) return;
    setBusy("find");
    setError("");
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
    if (!number) return;
    if (flag({
      ...(registerName.trim() ? {} : { name: "Enter the customer’s name." }),
      ...(!registerEmail.trim() || emailShape.test(registerEmail.trim()) ? {} : { email: "Enter a full email address, or leave this empty." }),
      ...(consent ? {} : { consent: "Tick this once the customer agrees to join." }),
    })) return;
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
    queueShown.current = false;
    setContext(null);
    setOrders(null);
    setCategory("");
    setStale(false);
    setLoadError("");
    setCart({});
    setTableId("");
    setCustomer(null);
    setPhone("");
    setSearched(false);
    setInviteCode("");
    setProblems({});
    setError("");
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
    if (!customer) { setError("Find or add the customer first."); return; }
    if (!lines.length) { setError("Add an item from the menu first."); return; }
    setBusy("place");
    setError("");
    try {
      const created = await call<CafeOrder>("cafe_staff_order_create", {
        c: cafe.id, o: outlet, table_id: tableId || null, customer: customer.id,
        items: lines.map((item) => ({ id: item.id, quantity: item.quantity })), note: note.trim() || null,
      });
      say(`Order ${created.number} sent for ${customer.name}. ${money(created.total)} to pay at the counter.`);
      setCart({});
      setNote("");
      setCustomer(null);
      setPhone("");
      setSearched(false);
      setInviteCode("");
      setTaking(false);
      setLane("received");
      await refreshOrders();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy("");
    }
  }

  async function updateOrder(order: CafeOrder, action: string, reason: string | null = null) {
    if (busy) return false;
    setBusy(order.id + action);
    setError("");
    try {
      const updated = await call<CafeOrder>("cafe_order_update", { order_id: order.id, action, reason });
      acted.current = order.id;
      say(action === "mark_paid"
        ? `Order ${updated.number} marked as paid. ${updated.earned > 0 ? `${count(updated.earned)} points added for ${updated.customer}.` : "It earned no points at the current rate."}`
        : action === "cancel" ? `Order ${updated.number} cancelled.` : `Order ${updated.number} is now ${updated.status}.`);
      await refreshOrders();
      return true;
    } catch (failure) {
      setError(errorText(failure));
      return false;
    } finally {
      setBusy("");
    }
  }

  function openPad() {
    setError("");
    setTaking(true);
    if (!customer) requestAnimationFrame(() => phoneField.current?.focus());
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
  const itemCount = lines.reduce((sum, item) => sum + item.quantity, 0);
  const missing = !lines.length ? "Add items from the menu." : !customer ? "Find the customer to send this order." : "";

  const ticket = (order: CafeOrder, next?: { label: string; action: string }) => <OrderTicket key={order.id} order={order} now={now} busy={busy} next={next} onUpdate={updateOrder} onCancel={(entry) => { setError(""); setCancelling(entry); }} />;

  const queue = (
    <VStack ref={board} gap={8}>
      <VStack gap={4}>
        {stacked && (
          <SegmentedControl label="Show orders" layout="fill" value={lane} onChange={(value) => setLane(value as CafeOrder["status"])}>
            {lanes.map((entry) => <SegmentedControlItem key={entry.status} value={entry.status} label={`${entry.title} ${orders ? waiting.filter((order) => order.status === entry.status).length : ""}`.trim()} />)}
          </SegmentedControl>
        )}
        <Grid columns={stacked ? 1 : 3} gap={4} align="start">
          {lanes.filter((entry) => !stacked || lane === entry.status).map((entry) => {
            const tickets = waiting.filter((order) => order.status === entry.status);
            return (
              <Card key={entry.status} variant="muted" padding={3} role="region" aria-label={entry.title} style={{ overflow: "visible" }}>
                <VStack gap={3}>
                  <HStack hAlign="between" vAlign="center">
                    <Heading level={2}>{entry.title}</Heading>
                    {orders && <Text color="secondary" hasTabularNumbers>{tickets.length}</Text>}
                  </HStack>
                  <div className={s.rail} />
                  {tickets.length > 0 && <Grid className={s.hung} columns={{ minWidth: 200 }} gap={3} align="start">{tickets.map((order) => ticket(order, { label: entry.next, action: entry.action }))}</Grid>}
                  {orders && !tickets.length && <Text as="p" color="secondary">{entry.empty}</Text>}
                  {!orders && !loadError && <Spinner label="Loading orders" />}
                </VStack>
              </Card>
            );
          })}
        </Grid>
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

  const who = (
    <VStack as="section" gap={4} aria-label="Customer and table">
      <form noValidate onSubmit={(event) => { event.preventDefault(); void findCustomer(); }}>
        <VStack gap={3}>
          <TextInput
            ref={phoneField} label="Customer mobile number" size="lg" width="100%" type="tel" inputMode="tel" autoComplete="off" placeholder="98765 43210" value={phone} status={fieldStatus("phone")}
            onChange={(value) => { setPhone(value); settle("phone"); setCustomer(null); setSearched(false); setInviteCode(""); }}
          />
          <HStack><Button type="submit" size="lg" label="Find customer" isLoading={busy === "find"} isDisabled={Boolean(busy) && busy !== "find"} /></HStack>
        </VStack>
      </form>
      {customer && (
        <VStack gap={0.5}>
          <Text weight="semibold">{customer.name}</Text>
          <Text color="secondary">Mobile ending {customer.last4}, {count(customer.available)} points available{!customer.linked && ". Account not linked yet"}</Text>
        </VStack>
      )}
      {inviteCode && (
        <Card>
          <VStack gap={1}>
            <Text color="secondary">Linking code</Text>
            <Text type="display-3" wordBreak="break-all">{inviteCode}</Text>
            <Text>Show it to the customer. It expires in 15 minutes.</Text>
          </VStack>
        </Card>
      )}
      {searched && !customer && (
        <form noValidate onSubmit={(event) => { event.preventDefault(); void registerCustomer(); }}>
          <VStack gap={4}>
            <VStack gap={0.5}><Text weight="semibold">No customer has this number.</Text><Text color="secondary">Add them to send the order.</Text></VStack>
            <Grid columns={{ minWidth: 220 }} gap={4}>
              <TextInput ref={nameField} label="Customer name" isRequired autoComplete="off" value={registerName} status={fieldStatus("name")} onChange={(value) => { setRegisterName(value.slice(0, 100)); settle("name"); }} />
              <TextInput ref={emailField} label="Email" isOptional type="email" autoComplete="off" description="Used to make a code that links their account" value={registerEmail} status={fieldStatus("email")} onChange={(value) => { setRegisterEmail(value.slice(0, 254)); settle("email"); }} />
            </Grid>
            <CheckboxInput ref={consentField} label="The customer agreed to join the loyalty programme." value={consent} status={fieldStatus("consent")} onChange={(checked) => { setConsent(checked); settle("consent"); }} />
            <HStack><Button type="submit" label="Add customer" isLoading={busy === "register"} isDisabled={Boolean(busy) && busy !== "register"} /></HStack>
          </VStack>
        </form>
      )}
      <Selector
        label="Table" size="lg" width="100%" value={tableId || "counter"}
        options={[{ value: "counter", label: "Counter or takeaway" }, ...(context?.tables ?? []).map((table) => ({ value: table.id, label: table.label }))]}
        onChange={(value) => setTableId(!value || value === "counter" ? "" : value)}
      />
    </VStack>
  );

  const menuList = (
    <PageSection title="Menu">
      {categories.length > 1 && (
        <ToggleButtonGroup label="Menu categories" value={category || "all"} onChange={(value) => setCategory(typeof value === "string" && value !== "all" ? value : "")} style={{ flexWrap: "wrap" }}>
          <ToggleButton value="all" label="Full menu" />
          {categories.map((name) => <ToggleButton key={name} value={name} label={name} />)}
        </ToggleButtonGroup>
      )}
      {!context && !loadError && <Spinner label="Loading the menu" />}
      {lines.length >= 30 && <Banner status="info" title="An order can have up to 30 different items" />}
      {context && !menu.length && <EmptyState headingLevel={3} title="The menu has no items on sale" description="The owner can add them in Menu." />}
      {categories.filter((name) => !category || name === category).map((name) => (
        <List key={name} hasDividers header={<Heading level={3}>{name}</Heading>}>
          {menu.filter((item) => item.category === name).map((item) => <MenuRow key={item.id} item={item} quantity={cart[item.id] ?? 0} full={lines.length >= 30} onChange={(delta) => change(item.id, delta)} />)}
        </List>
      ))}
    </PageSection>
  );

  const summary = (
    <Card padding={5}>
      <VStack as="section" gap={4} aria-label="This order">
        <Heading level={2}>Order for {context?.tables.find((table) => table.id === tableId)?.label ?? "the counter"}</Heading>
        {lines.length
          ? <OrderLines lines={lines.map((item) => ({ key: item.id, name: item.name, quantity: item.quantity, total: item.price * item.quantity }))} onLess={(id) => change(id, -1)} />
          : <Text as="p" color="secondary">No items yet.</Text>}
        <TextInput label="Kitchen note" isOptional width="100%" value={note} placeholder="No onion, less spicy" onChange={(value) => setNote(value.slice(0, 240))} />
        <Divider />
        <HStack hAlign="between" vAlign="center">
          <Text color="secondary">{itemCount} {itemCount === 1 ? "item" : "items"}</Text>
          <Text type="large" weight="bold" hasTabularNumbers>{money(total)}</Text>
        </HStack>
        <VStack gap={2}>
          <Button variant="primary" size="lg" width="100%" label="Send order" isLoading={busy === "place"} isDisabled={busy !== "place" && (Boolean(busy) || !customer || !lines.length)} onClick={() => void placeOrder()} />
          {missing && <Text as="p" color="secondary">{missing}</Text>}
        </VStack>
      </VStack>
    </Card>
  );

  return (
    <VStack gap={6}>
      <PageHeader title={taking ? "New order" : "Orders"}>
        <HStack gap={3} vAlign="end" wrap="wrap">
          {activeOutlets.length > 1
            ? <Selector label="Outlet" width={200} value={outlet} options={activeOutlets.map((item) => ({ value: item.id, label: item.name }))} onChange={(value) => { if (value && value !== outlet) changeOutlet(value); }} />
            : <HStack vAlign="center" style={{ alignSelf: "center" }}><Text weight="semibold">{activeOutlets[0].name}</Text></HStack>}
          {taking
            ? <Button label="Back to queue" icon={<Icon icon={ArrowLeft} />} endContent={received > 0 ? <Badge label={count(received)} aria-label={`${received} waiting in Received`} /> : undefined} onClick={() => { setError(""); setTaking(false); }} />
            : <Button variant="primary" label={lines.length || customer ? "Continue new order" : "New order"} icon={<Icon icon={Plus} />} onClick={openPad} />}
        </HStack>
      </PageHeader>
      {error && !cancelling && (
        <Banner
          status="error" role="alert" title={error}
          endContent={<Button size="sm" variant="ghost" label="Close" onClick={() => setError("")} />}
        />
      )}
      {loadError && <Banner status="error" role="alert" title={loadError} endContent={<Button size="sm" label="Load again" onClick={() => { setLoadError(""); setAttempt(attempt + 1); }} />} />}
      {stale && !loadError && <Banner status="warning" role="status" title="The queue has stopped updating. Check the connection." endContent={<Button size="sm" label="Refresh queue" onClick={() => void refreshOrders()} />} />}
      {taking ? (
        <Stack direction={stacked ? "vertical" : "horizontal"} gap={8} vAlign={stacked ? undefined : "start"}>
          <StackItem size="fill"><VStack gap={8}>{who}{menuList}</VStack></StackItem>
          <StackItem style={stacked ? undefined : { width: 320, flexShrink: 0, position: "sticky", top: "var(--spacing-6)" }}>{summary}</StackItem>
        </Stack>
      ) : queue}
      {cancelling && (
        <CancelOrder
          key={cancelling.id} order={cancelling} error={error} busy={busy === cancelling.id + "cancel"} onClose={() => { setError(""); setCancelling(null); }}
          onConfirm={(reason) => void updateOrder(cancelling, "cancel", reason).then((done) => { if (done) setCancelling(null); })}
        />
      )}
      <VisuallyHidden role="status">{received ? `${received} ${received === 1 ? "order" : "orders"} waiting in Received` : ""}</VisuallyHidden>
    </VStack>
  );
}
