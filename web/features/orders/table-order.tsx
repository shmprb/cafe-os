"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, Layout, LayoutContent, LayoutFooter, LayoutHeader, StackItem, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { ScrollableArea } from "@astryxdesign/core/ScrollableArea";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TopNav, TopNavHeading } from "@astryxdesign/core/TopNav";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";

import { useHydrated } from "@/components/auth/use-hydrated";
import { Dome } from "@/components/layout/brand";
import { PageHeader, PageSection } from "@/components/layout/page";
import { call, type CafeOrder, type TableOrder } from "@/lib/api";
import { Notice } from "@/components/loyalty/ui";
import { money } from "@/components/loyalty/format";

const steps: [CafeOrder["status"], string][] = [["received", "Received"], ["preparing", "Preparing"], ["ready", "Ready"], ["served", "Served"]];
const finished = (order: CafeOrder) => order.status === "served" && order.payment === "paid";
const count = (value: number) => `${value} ${value === 1 ? "item" : "items"}`;

/** The menu scrolls between a bar that says where you are and one that sends the order. */
export function TableFrame({ header, footer, children }: { header?: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode }) {
  return <AppShell
    variant="surface"
    topNav={<TopNav heading={<TopNavHeading logo={<Dome />} heading="Maître" headingHref="/my" />} endContent={<Button variant="ghost" label="My points" href="/my" />} />}
  >
    <Layout contentWidth={1040} padding={4} defaultHasDividers header={header} footer={footer} content={<LayoutContent>{children}</LayoutContent>} />
  </AppShell>;
}

function Payment({ order }: { order: CafeOrder }) {
  const paid = order.payment === "paid";
  return <HStack gap={2} vAlign="center" wrap="wrap">
    <Badge variant={paid ? "success" : "warning"} label={paid ? "Paid" : "Pay at counter"} />
    {paid && order.earned > 0 && <Text>{order.earned} points added. You can use them tomorrow.</Text>}
  </HStack>;
}

function Items({ order }: { order: CafeOrder }) {
  return <VStack gap={0.5}>
    {order.items.map((item, index) => <Text key={index}>{item.quantity} × {item.name}</Text>)}
    {order.note && <Text color="secondary">Note: {order.note}</Text>}
  </VStack>;
}

/** An order the kitchen or the counter still has to finish. */
function Ticket({ order }: { order: CafeOrder }) {
  const card = useRef<HTMLDivElement>(null);
  const at = steps.findIndex(([status]) => status === order.status);
  const news = `${steps[at]?.[1]}, ${order.payment === "paid" ? "paid" : "not paid"}`;
  const [first] = useState(news);
  const seen = useRef(news);
  // The bar grows by itself; a ring around the ticket shows which order moved.
  useEffect(() => {
    if (seen.current === news) return;
    seen.current = news;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    card.current?.animate([{ boxShadow: "0 0 0 0 var(--color-accent)" }, { boxShadow: "0 0 0 var(--spacing-3) transparent" }], { duration: 1100, easing: "cubic-bezier(.2, .8, .2, 1)" });
  }, [news]);
  return <Card ref={card} role="article" aria-label={`Order ${order.number}`}>
    <VStack gap={4}>
      <HStack hAlign="between" gap={4} wrap="wrap"><Heading level={3}>{order.number}</Heading><Text type="large" weight="semibold" textWrap="nowrap" hasTabularNumbers>{money(order.total)}</Text></HStack>
      <Stepper label="Order status" density="compact" activeStep={at} horizontalOptions={{ minimumStepWidth: 72, collapsedVariant: "withLabel" }}>
        {steps.map(([status, label], index) => <Step key={status} step={index} label={label} indicator="none" />)}
      </Stepper>
      <Items order={order} />
      <Payment order={order} />
      <VisuallyHidden role="status">{news === first ? "" : `Order ${order.number}: ${news}.`}</VisuallyHidden>
    </VStack>
  </Card>;
}

export function TableOrderPage({ token, initial }: { token: string; initial: TableOrder }) {
  const [ctx, setCtx] = useState(initial);
  // The menu shows before the page can take taps, so a tap that would be lost is not offered.
  const ready = useHydrated();
  const [cart, setCart] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [closed, setClosed] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const shown = useRef(initial.orders);

  /** Cancelled orders leave the list, so say so when one that was open is gone. */
  function show(fresh: TableOrder) {
    const gone = shown.current.filter((order) => !finished(order) && !fresh.orders.some(({ id }) => id === order.id));
    shown.current = fresh.orders;
    setCtx(fresh);
    if (gone.length) {
      setNotice("");
      setClosed(`${gone.map((order) => order.number).join(", ")} is no longer open. Ask staff if you did not expect this.`);
    }
  }

  async function refresh(silent = false) {
    try {
      show(await call<TableOrder>("cafe_order_table", { p_token: token }));
    } catch (failure) {
      if (!silent) setError(failure instanceof Error ? failure.message : "The order status did not refresh. Try again.");
    }
  }

  const latest = useRef(show);
  useEffect(() => { latest.current = show; });
  useEffect(() => {
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const fresh = await call<TableOrder>("cafe_order_table", { p_token: token });
        if (!stopped) latest.current(fresh);
      } catch {
        // Keep showing the last loaded menu and orders if a poll is interrupted.
      }
    }, 5000);
    return () => { stopped = true; clearInterval(timer); };
  }, [token]);

  function change(itemId: string, delta: number) {
    setError("");
    // The minus button goes when nothing is left, so move focus to plus.
    if (delta < 0 && cart[itemId] === 1) document.getElementById(`add-${itemId}`)?.focus();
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
  const pieces = lines.reduce((sum, item) => sum + item.quantity, 0);
  const categories = [...new Set(ctx.menu.map((item) => item.category))];
  const live = ctx.orders.filter((order) => !finished(order));
  const done = ctx.orders.filter(finished);

  async function placeOrder() {
    if (pending) return;
    // Only what is listed: a dish taken off the menu since it was added cannot be ordered.
    const items = lines.map(({ id, quantity }) => ({ id, quantity }));
    if (!items.length) { setError("Add at least one item before you place the order."); return; }
    if (items.length > 30) { setError("One order holds up to 30 different dishes. Remove some, then send them as a second order."); return; }
    setPending(true);
    setError("");
    setNotice("");
    setClosed("");
    try {
      const placed = await call<CafeOrder>("cafe_order_place", { p_token: token, p_items: items, p_note: note.trim() || null });
      setNotice(`Order ${placed.number} sent to ${ctx.cafe.name}. Pay at the counter when you finish.`);
      setCart({});
      setNote("");
      await refresh(true);
      top.current?.scrollIntoView({ block: "start" });
      top.current?.focus({ preventScroll: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The order was not sent. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <TableFrame
    header={categories.length > 1 && <LayoutHeader padding={2}>
      <ScrollableArea axis="inline" label="Menu sections">
        <HStack as="nav" aria-label="Menu sections" gap={1}>{categories.map((category, index) => <Button key={category} variant="ghost" label={category} onClick={() => document.getElementById(`menu-${index}`)?.scrollIntoView({ block: "start" })} />)}</HStack>
      </ScrollableArea>
    </LayoutHeader>}
    footer={(lines.length > 0 || error) && <LayoutFooter>
      <VStack gap={3}>
        {error && <Notice>{error}</Notice>}
        {lines.length > 0 && <HStack hAlign="between" vAlign="center" gap={4}>
          <VStack>
            <Text>Total to pay at counter</Text>
            <HStack gap={2} vAlign="center"><Text type="large" weight="semibold" textWrap="nowrap" hasTabularNumbers>{money(total)}</Text><Text color="secondary">{count(pieces)}</Text></HStack>
          </VStack>
          <Button variant="primary" size="lg" label="Place order" isLoading={pending} onClick={() => void placeOrder()} />
        </HStack>}
      </VStack>
    </LayoutFooter>}
  >
    <Grid columns={{ minWidth: 320, max: 2 }} gap={8}>
      <VStack gap={6}>
        <VStack ref={top} tabIndex={-1}>
          <PageHeader title={`Order at ${/[a-z]/i.test(ctx.table.label) ? "" : "table "}${ctx.table.label}`} description={`${ctx.cafe.name}, ${ctx.outlet.name}`} />
        </VStack>
        {closed && <Notice tone="info">{closed}</Notice>}
        {notice && <Notice tone="good">{notice}</Notice>}
        {live.length > 0 && <PageSection title="Orders in progress" actions={<Button size="sm" label="Refresh order status" onClick={() => void refresh()} />}>
          {live.map((order) => <Ticket key={order.id} order={order} />)}
        </PageSection>}
        {!ctx.menu.length && <EmptyState icon={<Dome size={56} />} headingLevel={2} title="Nothing to order right now" description="No dish on the menu is available. Ask staff what you can order." />}
        {categories.map((category, index) => <VStack id={`menu-${index}`} key={category}>
          <PageSection title={category}>
            <List hasDividers edge="flush">{ctx.menu.filter((item) => item.category === category).map((item) => {
              const quantity = cart[item.id] ?? 0;
              return <ListItem
                key={item.id}
                label={<Text weight="semibold">{item.name}</Text>}
                description={<VStack gap={0.5}>
                  {item.description && <Text color="secondary">{item.description}</Text>}
                  <Text textWrap="nowrap" hasTabularNumbers>{money(item.price)}</Text>
                </VStack>}
                endContent={<HStack gap={2} vAlign="center">
                  {quantity > 0 && <>
                    <IconButton size="lg" variant="secondary" label={`Remove ${item.name}`} icon={<Icon icon={Minus} color="inherit" />} onClick={() => change(item.id, -1)} />
                    <Text weight="semibold" hasTabularNumbers role="status" aria-label={`${item.name} quantity: ${quantity}`}>{quantity}</Text>
                  </>}
                  <IconButton id={`add-${item.id}`} size="lg" variant="secondary" label={`Add ${item.name}`} isDisabled={!ready || quantity >= 20} icon={<Icon icon={Plus} color="inherit" />} onClick={() => change(item.id, 1)} />
                </HStack>}
              />;
            })}</List>
          </PageSection>
        </VStack>)}
      </VStack>
      <VStack gap={8}>
        <PageSection title="Your order">
          {!lines.length ? <Text as="p">Add items from the menu. They are listed here before you send them.</Text> : <VStack gap={2}>
            {lines.map((item) => <HStack key={item.id} gap={4}><StackItem size="fill"><Text>{item.quantity} × {item.name}</Text></StackItem><Text textWrap="nowrap" hasTabularNumbers>{money(item.price * item.quantity)}</Text></HStack>)}
            <Divider />
            <TextInput label="Note for the kitchen" isOptional width="100%" value={note} onChange={(value) => setNote(value.slice(0, 240))} placeholder="No onion, sauce on the side" />
          </VStack>}
          <Text as="p" color="secondary">You pay at the counter. Points are added when staff mark the order paid, and each order earns on its paid total.</Text>
        </PageSection>
        {done.length > 0 && <PageSection title="Earlier orders">
          <List hasDividers edge="flush">{done.map((order) => <ListItem
            key={order.id} align="start"
            label={<Text weight="semibold">{order.number}</Text>}
            description={<VStack gap={2}><Items order={order} /><Payment order={order} /></VStack>}
            endContent={<Text weight="semibold" textWrap="nowrap" hasTabularNumbers>{money(order.total)}</Text>}
          />)}</List>
        </PageSection>}
      </VStack>
    </Grid>
  </TableFrame>;
}
