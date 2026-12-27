"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Minus } from "lucide-react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Selector } from "@astryxdesign/core/Selector";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { call, callOnce, type Customer, type MenuItem, type OrderContext } from "@/lib/api";
import { isEmail, limit } from "@/lib/validation/typed";
import { PageSection } from "@/components/layout/page";
import { money, phoneNumber, pointsText } from "@/components/loyalty/format";
import { Held, MOST_DISHES, Quantity, useBasket } from "./basket";
import { itemCount, problemText, type Order } from "./order";
import s from "./orders.module.css";

type Field = "name" | "email" | "consent";
/** What the server said about one mobile number. */
type Answer = { customer: Customer | null; code: string };

export type Lines = { key: string; name: string; quantity: number; total: number }[];
export function OrderLines({ lines, onLess }: { lines: Lines; onLess?: (id: string) => void }) {
  return (
    <List density="compact" edge="flush" aria-label="Items">
      {lines.map((line) => (
        <ListItem
          key={line.key}
          label={<HStack gap={3} vAlign="center"><Text type="large" weight="bold" hasTabularNumbers>{line.quantity}</Text><Text wordBreak="break-word">{line.name}</Text></HStack>}
          endContent={
            <HStack gap={2} vAlign="center">
              <Text color="secondary" hasTabularNumbers>{money(line.total)}</Text>
              {onLess && <IconButton data-next="" size="sm" variant="ghost" label={`Take one ${line.name} off`} icon={<Icon icon={Minus} />} onClick={() => onLess(line.key)} />}
            </HStack>
          }
        />
      ))}
    </List>
  );
}

function MenuRow({ item, quantity, isFull, onChange }: { item: MenuItem; quantity: number; isFull: boolean; onChange: (by: number) => void }) {
  const add = useRef<HTMLButtonElement>(null);
  return (
    <ListItem
      interactiveRef={add} isSelected={quantity > 0}
      label={<Text weight="semibold">{item.name}</Text>}
      description={<Text type="supporting" color="secondary">{money(item.price)}{item.description && `, ${item.description}`}</Text>}
      endContent={<Quantity addRef={add} name={item.name} quantity={quantity} isFull={isFull} onChange={onChange} />}
    />
  );
}

/** Adds the person behind one mobile number. Mounted with that number as its key, so nothing typed for one person stays for the next. */
function NewCustomer({ cafe, outlet, number, nameField, onAdded }: {
  cafe: string; outlet: string; number: string; nameField: React.Ref<HTMLInputElement>; onAdded: (customer: Customer) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [problems, setProblems] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const status = (field: Field) => problems[field] ? { type: "error" as const, message: problems[field] } : undefined;
  const settle = (field: Field) => setProblems((current) => ({ ...current, [field]: undefined }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found: typeof problems = {
      ...(name.trim() ? {} : { name: "Enter the customer’s name." }),
      ...(!email.trim() || isEmail(email) ? {} : { email: "Enter a full email address, or leave this empty." }),
      ...(consent ? {} : { consent: "Tick this once the customer agrees to join." }),
    };
    setProblems(found);
    const first = (["name", "email", "consent"] as const).findIndex((field) => found[field]);
    if (first >= 0) return form.current?.querySelectorAll("input")[first]?.focus();
    setBusy(true);
    setError("");
    try {
      // One number is one customer, so the server knows a repeat of this by the number.
      onAdded(await callOnce<Customer>("cafe_register_loyalty_customer", {
        p_cafe: cafe, p_outlet: outlet, p_phone: number, p_name: name.trim(), agree: true, ...(email.trim() ? { email_address: email.trim() } : {}),
      }));
    } catch (failure) {
      setError(problemText(failure, "The connection dropped, so this customer may or may not have been added. Press Add customer again. It will not add them twice."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={form} noValidate onSubmit={(event) => void submit(event)}>
      <VStack gap={4}>
        <VStack gap={0.5}><Text weight="semibold">No customer has this number.</Text><Text color="secondary">Add them to send the order.</Text></VStack>
        <Grid columns={{ minWidth: 220 }} gap={4}>
          <TextInput ref={nameField} label="Customer name" isRequired autoComplete="off" value={name} status={status("name")} onChange={(value) => { setName(limit(value, 100)); settle("name"); }} />
          <TextInput label="Email" isOptional type="email" autoComplete="off" description="Used to make a code that links their account" value={email} status={status("email")} onChange={(value) => { setEmail(limit(value, 254)); settle("email"); }} />
        </Grid>
        <CheckboxInput label="The customer agreed to join the loyalty programme." value={consent} status={status("consent")} onChange={(checked) => { setConsent(checked); settle("consent"); }} />
        {error && <Banner status="error" role="alert" title={error} />}
        <HStack><Button type="submit" label="Add customer" isLoading={busy} /></HStack>
      </VStack>
    </form>
  );
}

/**
 * One order being taken by staff. It holds the whole draft, and is mounted with the outlet and the draft
 * number as its key: a new guest or another outlet always starts from nothing.
 */
export function OrderPad({ cafe, outlet, context, place, say, onStarted, onSent }: {
  cafe: string; outlet: string;
  context: { data: OrderContext | undefined; failure: unknown; check: () => unknown };
  place: (params: Record<string, unknown>) => Promise<Order>;
  say: (text: string) => void;
  /** Whether there is anything to come back to. */
  onStarted: (started: boolean) => void;
  onSent: (order: Order) => void;
}) {
  const menu = context.data?.menu ?? [];
  const tables = context.data?.tables ?? [];
  const basket = useBasket(menu);
  const [phone, setPhone] = useState("");
  const [phoneProblem, setPhoneProblem] = useState("");
  // Every answer is kept under the number it was asked for, so a late one cannot select the wrong person.
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [asking, setAsking] = useState("");
  const [tableId, setTableId] = useState("");
  const [category, setCategory] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState({ about: "", text: "" });
  const phoneField = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const tableField = useRef<HTMLElement>(null);
  const who = useRef<HTMLElement>(null);
  const follow = useRef(false);
  const mounted = useRef(true);

  const number = phoneNumber(phone) ?? "";
  const answer: Answer | undefined = answers[number];
  const customer = answer?.customer ?? null;
  const categories = [...new Set(menu.map((item) => item.category))];
  const shownCategory = categories.includes(category) ? category : "";
  const started = Boolean(phone.trim() || basket.pieces || basket.note.trim() || tableId);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { onStarted(started); return () => onStarted(false); }, [started, onStarted]);
  // The next thing to fill in gets focus, unless the person has already moved on.
  useEffect(() => {
    if (!follow.current || !answer) return;
    follow.current = false;
    (answer.customer ? tableField : nameField).current?.focus();
  }, [answer]);

  function keep(about: string, next: Answer) {
    const active = document.activeElement;
    follow.current = !active || active === document.body || Boolean(active.closest("form") && who.current?.contains(active));
    setAnswers((all) => ({ ...all, [about]: next }));
  }

  async function find(event: FormEvent) {
    event.preventDefault();
    if (!number) {
      setPhoneProblem("Enter a 10-digit Indian mobile number.");
      phoneField.current?.focus();
      return;
    }
    if (asking === number) return;
    setAsking(number);
    setError({ about: "", text: "" });
    try {
      keep(number, { customer: await call<Customer | null>("cafe_find_loyalty_customer", { p_cafe: cafe, p_outlet: outlet, p_phone: number }), code: "" });
    } catch (failure) {
      setError({ about: number, text: problemText(failure, "The search did not finish. Check the connection, then press Find customer again.") });
    } finally {
      setAsking((current) => (current === number ? "" : current));
    }
  }

  async function send() {
    if (sending || !customer || !basket.lines.length) return;
    const to = { c: cafe, o: outlet, table_id: tableId || null, customer: customer.id };
    setSending(true);
    setError({ about: "", text: "" });
    try {
      const { order, isEmpty } = await basket.send(to, (contents, req) => place({ ...to, ...contents, req }));
      const news = order.status === "cancelled" ? `Order ${order.number} was sent and has since been cancelled.` : `Order ${order.number} sent for ${customer.name}. ${money(order.total)} to pay at the counter.`;
      say(isEmpty ? news : `${news} What you changed after sending is still in the new order.`);
      if (mounted.current && isEmpty) onSent(order);
    } catch (failure) {
      const text = problemText(failure, "The connection dropped, so this order may or may not have been sent. Press Send order again to find out. That will not create a second order.");
      if (mounted.current) setError({ about: "", text });
      else if (text) say(`The order for ${customer.name} was not confirmed. Check the queue at that outlet.`);
    } finally {
      setSending(false);
    }
  }

  const missing = !basket.lines.length ? "Add items from the menu." : !customer ? "Find the customer to send this order." : "";
  const person = customer ? `${customer.name}, mobile ending ${customer.last4}, ${pointsText(customer.available)} available.` : "";

  return (
    <div className={s.pad}>
      <Held while={basket.isUnsure}><VStack gap={8}>
        <VStack ref={who} as="section" gap={4} aria-label="Customer and table" tabIndex={-1}>
          <form noValidate onSubmit={(event) => void find(event)}>
            <VStack gap={3}>
              <TextInput
                ref={phoneField} label="Customer mobile number" size="lg" width="100%" type="tel" inputMode="tel" autoComplete="off" placeholder="98765 43210" value={phone}
                status={phoneProblem ? { type: "error", message: phoneProblem } : undefined} onChange={(value) => { setPhone(limit(value, 40)); setPhoneProblem(""); }}
              />
              <HStack><Button type="submit" size="lg" label="Find customer" isLoading={Boolean(asking) && asking === number} /></HStack>
            </VStack>
          </form>
          {error.text && error.about === number && number && <Banner status="error" role="alert" title={error.text} />}
          {customer && (
            <VStack gap={0.5}>
              <Text weight="semibold" wordBreak="break-word">{customer.name}</Text>
              <Text color="secondary">Mobile ending {customer.last4}, {pointsText(customer.available)} available{!customer.linked && ". Account not linked yet"}</Text>
            </VStack>
          )}
          {answer?.code && (
            <Card>
              <VStack gap={1}>
                <Text color="secondary">Linking code</Text>
                <Text type="display-3" wordBreak="break-all">{answer.code}</Text>
                <Text>Show it to the customer. It expires in 15 minutes.</Text>
              </VStack>
            </Card>
          )}
          {answer && !customer && <NewCustomer key={number} cafe={cafe} outlet={outlet} number={number} nameField={nameField} onAdded={(created) => keep(number, { customer: created, code: created.code ?? "" })} />}
          <Selector
            ref={tableField} label="Table" size="lg" width="100%" value={tableId || "counter"}
            options={[{ value: "counter", label: "Counter or takeaway" }, ...tables.map((table) => ({ value: table.id, label: table.label }))]}
            onChange={(value) => setTableId(!value || value === "counter" ? "" : value)}
          />
        </VStack>
        <PageSection title="Menu">
          {categories.length > 1 && (
            <ToggleButtonGroup label="Menu categories" value={shownCategory || "all"} onChange={(value) => setCategory(typeof value === "string" && value !== "all" ? value : "")} style={{ flexWrap: "wrap" }}>
              <ToggleButton value="all" label="Full menu" />
              {categories.map((name) => <ToggleButton key={name} value={name} label={name} />)}
            </ToggleButtonGroup>
          )}
          {!context.data && (context.failure
            ? <Banner status="error" role="alert" title={problemText(context.failure, "The menu did not load. Check the connection.") || "The menu did not load."} endContent={<Button size="sm" label="Try again" onClick={() => void context.check()} />} />
            : <Spinner label="Loading the menu" />)}
          {basket.isFull && <Banner status="info" title={`An order can have up to ${MOST_DISHES} different items`} />}
          {context.data && !menu.length && <EmptyState headingLevel={3} title="The menu has no items on sale" description="The owner can add them in Menu." />}
          {categories.filter((name) => !shownCategory || name === shownCategory).map((name) => (
            <List key={name} hasDividers header={<Heading level={3}>{name}</Heading>}>
              {menu.filter((item) => item.category === name).map((item) => <MenuRow key={item.id} item={item} quantity={basket.quantity(item.id)} isFull={basket.isFull} onChange={(by) => basket.change(item.id, by)} />)}
            </List>
          ))}
        </PageSection>
      </VStack></Held>
      <Card padding={5} className={s.summary}>
        <VStack as="section" gap={4} aria-label="This order" tabIndex={-1}>
          <Heading level={2}>Order for {tables.find((table) => table.id === tableId)?.label ?? "the counter"}</Heading>
          {basket.lines.length
            ? <OrderLines lines={basket.lines.map(({ id, ...line }) => ({ key: id, ...line }))} onLess={basket.isUnsure ? undefined : (id) => basket.change(id, -1)} />
            : <Text as="p" color="secondary">No items yet.</Text>}
          <TextInput label="Kitchen note" isOptional width="100%" value={basket.note} placeholder="No onion, less spicy" onChange={basket.setNote} isDisabled={basket.isUnsure} />
          <Divider />
          <HStack hAlign="between" vAlign="center">
            <Text color="secondary">{itemCount(basket.pieces)}</Text>
            <Text type="large" weight="bold" hasTabularNumbers>{money(basket.total)}</Text>
          </HStack>
          {error.text && !error.about && <Banner status="error" role="alert" title={error.text} />}
          <VStack gap={2}>
            <Button variant="primary" size="lg" width="100%" label="Send order" isLoading={sending} isDisabled={!sending && (!customer || !basket.lines.length)} onClick={() => void send()} />
            {missing && <Text as="p" color="secondary">{missing}</Text>}
          </VStack>
        </VStack>
      </Card>
      <VisuallyHidden role="status">{person}</VisuallyHidden>
      <VisuallyHidden role="status">{basket.news}</VisuallyHidden>
    </div>
  );
}
