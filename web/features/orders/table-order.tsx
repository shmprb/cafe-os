"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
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
import { call, callOnce, type TableOrder } from "@/lib/api";
import { useLive } from "@/lib/live";
import { Notice } from "@/components/loyalty/ui";
import { money } from "@/components/loyalty/format";
import { Held, MOST_DISHES, Quantity, useBasket } from "./basket";
import { itemCount, pointsNews, problemText, withOrder, type Order } from "./order";
import { Freshness, useHeldFocus } from "./screen";

export type TableVisit = Omit<TableOrder, "orders"> & { orders: Order[] };
const steps: [Order["status"], string][] = [["received", "Received"], ["preparing", "Preparing"], ["ready", "Ready"], ["served", "Served"]];
const finished = (order: Order) => order.status === "served" && order.payment === "paid";

/** The menu scrolls between a bar that says where you are and one that sends the order. */
export function TableFrame({ header, footer, children, pointsHref = "/my" }: { pointsHref?: string; header?: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode }) {
  return <AppShell
    variant="surface"
    topNav={<TopNav heading={<TopNavHeading logo={<Dome />} heading="Maître" headingHref={pointsHref} />} endContent={<Button variant="ghost" label="My points" href={pointsHref} />} />}
  >
    <Layout contentWidth={1040} padding={4} defaultHasDividers header={header} footer={footer} content={<LayoutContent>{children}</LayoutContent>} />
  </AppShell>;
}

/** Loads the page again on the server, for when it could not be shown. */
export function TryAgain() {
  const router = useRouter();
  const [waiting, start] = useTransition();
  return <Button variant="primary" label="Try again" isLoading={waiting} onClick={() => start(() => router.refresh())} />;
}

function Payment({ order }: { order: Order }) {
  const paid = order.payment === "paid";
  const points = paid ? pointsNews(order) : "";
  return <HStack gap={2} vAlign="center" wrap="wrap">
    <Badge variant={paid ? "success" : "warning"} label={paid ? "Paid" : "Pay at counter"} />
    {/* This stays true on whatever day it is read. The day itself is known only to the server. */}
    {points && <Text>{points}.{order.earned > 0 && " Points can be used from the day after you pay."}</Text>}
  </HStack>;
}

function Items({ order }: { order: Order }) {
  return <VStack gap={0.5}>
    {order.items.map((item, index) => <Text key={index}>{item.quantity} × {item.name}</Text>)}
    {order.note && <Text color="secondary">Note: {order.note}</Text>}
  </VStack>;
}

/** An order the kitchen or the counter still has to finish. */
function Ticket({ order }: { order: Order }) {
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

export function TableOrderPage({ token, initial }: { token: string; initial: TableVisit }) {
  const live = useLive<TableVisit>(token, (key) => call("cafe_order_table", { p_token: key }, 10000), { every: 5000, initial });
  const ctx = live.data ?? initial;
  const basket = useBasket(ctx.menu);
  // The menu shows before the page can take taps, so a tap that would be lost is not offered.
  const ready = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [closed, setClosed] = useState("");
  const [seen, setSeen] = useState(ctx.orders);
  const top = useRef<HTMLDivElement>(null);
  const holdFocus = useHeldFocus();

  // Cancelled orders leave the list, so say so when one that was open is gone.
  if (seen !== ctx.orders) {
    setSeen(ctx.orders);
    const gone = seen.filter((order) => !finished(order) && !ctx.orders.some(({ id }) => id === order.id));
    if (gone.length) {
      setNotice("");
      setClosed(`${gone.map((order) => order.number).join(", ")} ${gone.length === 1 ? "is" : "are"} no longer open. Ask staff if you did not expect this.`);
    }
  }

  const { lines } = basket;
  const categories = [...new Set(ctx.menu.map((item) => item.category))];
  const open = ctx.orders.filter((order) => !finished(order));
  const done = ctx.orders.filter(finished);
  function change(id: string, by: number) {
    setError("");
    basket.change(id, by);
  }

  async function placeOrder() {
    if (pending || !lines.length) return;
    setPending(true);
    setError("");
    setNotice("");
    setClosed("");
    try {
      const { order, isEmpty } = await basket.send({ token }, (contents, req) => live.act(async () => {
        const placed = await callOnce<Order>("cafe_order_place", { p_token: token, p_items: contents.items, p_note: contents.note, p_req: req });
        if (placed.status !== "cancelled") live.put((data) => ({ ...data, orders: withOrder(data.orders, placed) }));
        return placed;
      }));
      const news = order.status === "cancelled" ? `Order ${order.number} was sent and has since been cancelled. Ask staff if you did not expect this.` : `Order ${order.number} sent to ${ctx.cafe.name}. Pay at the counter when you finish.`;
      setNotice(isEmpty ? news : `${news} What you changed after sending is still in your order below.`);
      top.current?.scrollIntoView({ block: "start" });
      top.current?.focus({ preventScroll: true });
    } catch (failure) {
      setError(problemText(failure, "The connection dropped, so your order may or may not have been sent. Press Place order again to find out. That will not create a second order."));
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
            <HStack gap={2} vAlign="center"><Text type="large" weight="semibold" textWrap="nowrap" hasTabularNumbers>{money(basket.total)}</Text><Text color="secondary">{itemCount(basket.pieces)}</Text></HStack>
          </VStack>
          <Button variant="primary" size="lg" label="Place order" isLoading={pending} onClick={() => void placeOrder()} />
        </HStack>}
      </VStack>
    </LayoutFooter>}
  >
    <div onFocus={holdFocus}><Grid columns={{ minWidth: 320, max: 2 }} gap={8}>
      <VStack gap={6}>
        <VStack ref={top} tabIndex={-1} gap={1}>
          <PageHeader title={`Order at ${/[a-z]/i.test(ctx.table.label) ? "" : "table "}${ctx.table.label}`} description={`${ctx.cafe.name}, ${ctx.outlet.name}`} />
          <Freshness live={live} ended="This page can no longer show your orders. Ask staff for help." />
        </VStack>
        {closed && <Notice tone="info">{closed}</Notice>}
        {notice && <Notice tone="good">{notice}</Notice>}
        {open.length > 0 && <PageSection title="Orders in progress" actions={<Button size="sm" label="Refresh order status" onClick={() => void live.check()} />}>
          {open.map((order) => <Ticket key={order.id} order={order} />)}
        </PageSection>}
        {!ctx.menu.length && <EmptyState icon={<Dome size={56} />} headingLevel={2} title="Nothing to order right now" description={ctx.taking ? "No dish on the menu is available. Ask staff what you can order." : "This table has stopped taking orders. Ask staff if you would like something else."} />}
        <Held while={basket.isUnsure}><VStack gap={6}>{categories.map((category, index) => <VStack id={`menu-${index}`} key={category}>
          <PageSection title={category}>
            <List hasDividers edge="flush">{ctx.menu.filter((item) => item.category === category).map((item) => {
              return <ListItem
                key={item.id}
                label={<Text weight="semibold">{item.name}</Text>}
                description={<VStack gap={0.5}>
                  {item.description && <Text color="secondary">{item.description}</Text>}
                  <Text textWrap="nowrap" hasTabularNumbers>{money(item.price)}</Text>
                </VStack>}
                endContent={<Quantity name={item.name} quantity={basket.quantity(item.id)} isFull={basket.isFull} isDisabled={!ready} onChange={(by) => change(item.id, by)} />}
              />;
            })}</List>
          </PageSection>
        </VStack>)}</VStack></Held>
      </VStack>
      <VStack gap={8}>
        <PageSection title="Your order">
          {!lines.length && !basket.note.trim() ? <Text as="p">Add items from the menu. They are listed here before you send them.</Text> : <VStack gap={2}>
            {lines.map((line) => <HStack key={line.id} gap={4}><StackItem size="fill"><Text>{line.quantity} × {line.name}</Text></StackItem><Text textWrap="nowrap" hasTabularNumbers>{money(line.total)}</Text></HStack>)}
            <Divider />
            <TextInput label="Note for the kitchen" isOptional width="100%" value={basket.note} onChange={basket.setNote} isDisabled={basket.isUnsure} placeholder="No onion, sauce on the side" />
          </VStack>}
          {basket.isFull && <Text as="p">One order holds up to {MOST_DISHES} different dishes. Send these, then start another.</Text>}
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
    </Grid><VisuallyHidden role="status">{basket.news}</VisuallyHidden></div>
  </TableFrame>;
}
