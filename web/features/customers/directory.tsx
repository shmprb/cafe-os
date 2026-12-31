"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Drawer, DrawerHeader } from "@astryxdesign/core/Drawer";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, Layout, LayoutContent, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Spinner } from "@astryxdesign/core/Spinner";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { proportional, Table, type TableColumn } from "@astryxdesign/core/Table";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { PageHeader, PageSection } from "@/components/layout/page";
import { useNarrow } from "@/components/layout/width";
import { dateTime, message, phoneNumber } from "@/components/loyalty/format";
import { Pager } from "@/components/loyalty/sales";
import { Notice } from "@/components/loyalty/ui";
import { step, useStepFocus } from "@/components/layout/step-focus";
import { cardLook, LoyaltyCard, type Look } from "@/features/marketing/shared";
import { isEmail, useEditor, useForm } from "@/features/owner/manage";
import { call, type Customer, type Reward } from "@/lib/api";
import { limit } from "@/lib/validation/typed";

type PrivacyCase = { id: string; name: string; customer: string; kind: string; at: string };
const privacyLabels: Record<string, string> = { access: "Copy of their data", correction: "Correct their data", erasure: "Erase their data", withdraw: "Left the loyalty programme" };
const number = new Intl.NumberFormat("en-IN");
/** What the six columns below need to show every value on one line. */
const tableWidth = 910;
const points = (value: number) => <Text hasTabularNumbers>{number.format(value)}</Text>;

function Failed({ children, retry }: { children: string; retry: () => void }) {
  return <Banner status="error" role="alert" title={children} endContent={<Button label="Try again" size="sm" onClick={retry} />} />;
}

export function CustomerDirectory({ cafe, brand, name, rewards, customerOrigin }: { customerOrigin: string; cafe: string; brand?: Look; name: string; rewards: Reward[] }) {
  const showToast = useToast();
  const [box, narrow] = useNarrow(tableWidth);
  const results = useStepFocus();
  const privacy = useStepFocus();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState({ page: 0, term: "", attempt: 0 });
  const [clients, setClients] = useState<Customer[] | null>(null);
  const [cases, setCases] = useState<PrivacyCase[] | null>(null);
  const [casesVersion, setCasesVersion] = useState(0);
  const [directoryError, setDirectoryError] = useState("");
  const [casesError, setCasesError] = useState("");
  const selected = useEditor<Customer>();
  const active = useEditor<PrivacyCase>();

  useEffect(() => {
    let cancelled = false;
    void call<Customer[]>("cafe_directory", { c: cafe, ...(query.term ? { search: query.term } : {}), page_no: query.page }).then(
      (records) => { if (!cancelled) setClients(records); },
      (failure) => { if (!cancelled) setDirectoryError(message(failure)); },
    );
    return () => { cancelled = true; };
  }, [cafe, query]);

  useEffect(() => {
    let cancelled = false;
    void call<PrivacyCase[]>("cafe_cases", { c: cafe }).then(
      (records) => { if (!cancelled) setCases(records); },
      (failure) => { if (!cancelled) setCasesError(message(failure)); },
    );
    return () => { cancelled = true; };
  }, [cafe, casesVersion]);

  function runSearch(page: number, term: string) {
    setDirectoryError("");
    setClients(null);
    selected.close();
    setQuery({ page, term, attempt: query.attempt + 1 });
  }

  const columns: TableColumn<Customer>[] = [
    { key: "name", header: "Customer", width: proportional(2, { minWidth: 180 }), renderCell: (client) => <VStack gap={0.5}><Text weight="semibold">{client.name}</Text><Text color="secondary">Mobile ending {client.last4}</Text></VStack> },
    { key: "available", header: "Available", align: "end", renderCell: (client) => points(client.available) },
    { key: "pending", header: "Pending", align: "end", renderCell: (client) => points(client.pending) },
    { key: "reserved", header: "Held", align: "end", renderCell: (client) => points(client.reserved) },
    { key: "linked", header: "Online account", width: proportional(1, { minWidth: 130 }), renderCell: (client) => client.linked ? "Linked" : <Text color="secondary">Not linked</Text> },
    { key: "id", header: "Details", align: "end", renderCell: (client) => <Button label="View" aria-label={`View ${client.name}`} size="sm" onClick={() => selected.open(client)} /> },
  ];

  return (
    <VStack gap={8}>
      <PageHeader title="Customers">
        {cases && cases.length > 0 && <Link href="#privacy" isStandalone hasUnderline>{cases.length} privacy {cases.length === 1 ? "request" : "requests"} waiting</Link>}
      </PageHeader>
      <VStack gap={4} ref={results}>
        <form method="post" role="search" onSubmit={(event) => { event.preventDefault(); runSearch(0, phoneNumber(search) ?? search.trim()); }}>
          <HStack gap={2} vAlign="end" maxWidth={480}>
            <StackItem size="fill"><TextInput label="Name or mobile number" type="search" width="100%" description="For a mobile number, enter all 10 digits." value={search} onChange={(value) => setSearch(limit(value, 100))} /></StackItem>
            <Button label="Search" type="submit" />
          </HStack>
        </form>
        <div ref={box} {...step}>
        {directoryError && <Failed retry={() => runSearch(query.page, query.term)}>{directoryError}</Failed>}
        {!directoryError && !clients && <Spinner label="Loading customers" />}
        {clients && (clients.length ? narrow ? (
          <List hasDividers edge="flush" density="spacious" aria-label="Customers">
            {clients.map((client) => <ListItem
              key={client.id}
              label={<Text weight="semibold">{client.name}</Text>}
              description={<Text color="secondary">Mobile ending {client.last4}. {number.format(client.available)} available, {number.format(client.pending)} pending, {number.format(client.reserved)} held, {client.linked ? "account linked" : "no account"}.</Text>}
              endContent={<Button label="View" aria-label={`View ${client.name}`} size="sm" onClick={() => selected.open(client)} />}
            />)}
          </List>
        ) : <Table data={clients} columns={columns} idKey="id" hasHover aria-label="Customers" />
          : query.term ? <EmptyState headingLevel={2} title="No customer matches this search" description="Check the spelling, or search the full mobile number." actions={<Button label="Show all customers" onClick={() => { setSearch(""); runSearch(0, ""); }} />} />
          : query.page ? <EmptyState headingLevel={2} title="No more customers" />
          : <EmptyState headingLevel={2} title="No customers yet" description="Staff add them at checkout with a name and mobile number." />)}
        </div>
        {clients && <Pager page={query.page} next={clients.length === 25} onChange={(next) => runSearch(next, query.term)} />}
      </VStack>
      <VStack ref={privacy}><div id="privacy" {...step}><PageSection title="Privacy requests">
        {casesError && <Failed retry={() => { setCasesError(""); setCasesVersion((current) => current + 1); }}>{casesError}</Failed>}
        {!cases && !casesError && <Spinner label="Loading privacy requests" />}
        {cases && (cases.length ? (
          <List hasDividers edge="flush" density="spacious" aria-label="Open privacy requests">
            {cases.map((item) => <ListItem
              key={item.id}
              label={<Text weight="semibold">{privacyLabels[item.kind] ?? item.kind}</Text>}
              description={<Text color="secondary">{item.name}, {dateTime(item.at)} (IST)</Text>}
              endContent={<Button label="Review" aria-label={`Review ${privacyLabels[item.kind] ?? item.kind} for ${item.name}`} size="sm" onClick={() => active.open(item)} />}
            />)}
          </List>
        ) : <EmptyState title="No open requests" description="When a customer asks to see, correct or erase their data, or to leave the loyalty programme, the request appears here." />)}
      </PageSection></div></VStack>
      {selected.record && <DirectoryDetail customerOrigin={customerOrigin} key={"customer" + selected.key} cafe={cafe} brand={brand} name={name} rewards={rewards} customer={selected.record} isOpen={selected.isOpen} close={selected.close} />}
      {active.record && <CaseDetail key={"case" + active.key} cafe={cafe} active={active.record} isOpen={active.isOpen} close={active.close} complete={() => {
        active.close();
        showToast({ body: `${privacyLabels[active.record?.kind ?? ""] ?? "Privacy request"} closed.` });
        setCasesVersion((current) => current + 1);
        runSearch(query.page, query.term);
      }} />}
    </VStack>
  );
}

function Panel({ title, note, isOpen, close, children }: { title: string; note: string; isOpen: boolean; close: () => void; children: ReactNode }) {
  return (
    <Drawer isOpen={isOpen} onOpenChange={(open) => { if (!open) close(); }} label={title} width={440} purpose="form">
      <Layout
        header={<DrawerHeader title={title} subtitle={note} onOpenChange={close} />}
        content={<LayoutContent><VStack gap={6}>{children}</VStack></LayoutContent>}
      />
    </Drawer>
  );
}

function DirectoryDetail({ cafe, brand, name, rewards, customer, isOpen, close, customerOrigin }: { customerOrigin: string; cafe: string; brand?: Look; name: string; rewards: Reward[]; customer: Customer; isOpen: boolean; close: () => void }) {
  const { values, set, status, check } = useForm({ email: "", evidence: "", confirmed: false }, {
    email: (value) => isEmail(value) ? undefined : "Enter the customer’s full email address.",
    evidence: (value) => value.trim().length < 3 ? "Describe the receipt you checked, in at least 3 characters." : undefined,
    confirmed: (value) => customer.linked && !value ? "Check the customer in person first, then tick this." : undefined,
  });
  const onOffer = rewards.filter((reward) => reward.active).sort((a, b) => a.cost - b.cost);
  const covered = onOffer.filter((reward) => reward.cost <= customer.available);
  const [shown, setShown] = useState(Math.min(0, customer.available));
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const account = useStepFocus();

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(customer.available));
    return () => cancelAnimationFrame(frame);
  }, [customer.available]);

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !check(event.currentTarget)) return;
    lock.current = true;
    setError("");
    setBusy(true);
    try {
      setCode(await call<string>("cafe_issue_link", { c: cafe, customer: customer.id, email_address: values.email.trim(), evidence: values.evidence.trim() }));
    } catch (failure) {
      setError(message(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Panel title={customer.name} note={`Mobile ending ${customer.last4}`} isOpen={isOpen} close={() => { if (!busy) close(); }}>
      <LoyaltyCard
        level={3} name={name} brand={cardLook(brand)} member={customer.name} points={shown}
        goal={onOffer.find((reward) => reward.cost > customer.available)} passed={[...new Set(covered.map((reward) => reward.cost))]}
        status={covered.length ? "Enough for every reward" : ""}
      />
      <MetadataList orientation="horizontal">
        <MetadataListItem label="Pending">{number.format(customer.pending)}</MetadataListItem>
        <MetadataListItem label="Held">{number.format(customer.reserved)}</MetadataListItem>
      </MetadataList>
      <Link href={`/protected/transactions?customer=${customer.id}`} isStandalone hasUnderline>See their receipts</Link>
      <VStack as="section" gap={4} ref={account}>
        <Heading level={3}>{customer.linked ? "Lost access to their account" : "Give them an online account"}</Heading>
        {code ? <VStack gap={3} role="status" {...step}>
          <Text as="p">Give this one-time code to {customer.name} only. It expires after 15 minutes.</Text>
          <CodeBlock aria-label="One-time code" code={code} hasLanguageLabel={false} isWrapped width="100%" />
          <Text as="p">They open <Text weight="semibold">{customerOrigin}/my/link</Text>, verify their email and enter the code.</Text>
        </VStack> : <>
          <Text as="p" color="secondary">Check one of their past POS receipts in person first. Then create a code and give it only to them.</Text>
          {error && <Notice>{error}</Notice>}
          <form method="post" noValidate onSubmit={issue}>
            <VStack gap={4}>
              <FormLayout defaultOptionality="required">
                <TextInput label="Customer email" type="email" isRequired width="100%" autoComplete="off" value={values.email} status={status("email")} isDisabled={busy} onChange={(value) => set("email", limit(value, 254))} />
                <TextInput label="What did you check?" isRequired width="100%" autoComplete="off" description="Describe the receipt briefly. Leave out passwords and personal data." value={values.evidence} status={status("evidence")} isDisabled={busy} onChange={(value) => set("evidence", limit(value, 240))} />
                {customer.linked && <CheckboxInput label="I checked this customer in person" isRequired description="Creating the code disconnects their old account at once and cancels its open approvals." value={values.confirmed} status={status("confirmed")} isDisabled={busy} onChange={(value) => set("confirmed", value)} />}
              </FormLayout>
              <HStack><Button label={customer.linked ? "Create recovery code" : "Create one-time code"} variant="primary" type="submit" isLoading={busy} /></HStack>
            </VStack>
          </form>
        </>}
      </VStack>
    </Panel>
  );
}

function CaseDetail({ cafe, active, isOpen, close, complete }: { cafe: string; active: PrivacyCase; isOpen: boolean; close: () => void; complete: () => void }) {
  const erases = active.kind === "erasure" || active.kind === "withdraw";
  const corrects = active.kind === "correction";
  const { values, set, status, check } = useForm({ name: "", reason: "", confirmed: false }, {
    name: (value) => corrects && !value.trim() ? "Enter the corrected name." : undefined,
    reason: (value) => value.trim() ? undefined : "Say what was done.",
    confirmed: (value) => erases && !value ? "Tick this to erase the customer." : undefined,
  });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);

  async function run(task: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(task);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(message(failure));
    } finally {
      lock.current = false;
      setBusy("");
    }
  }

  function exportData() {
    void run("export", async () => {
      const data = await call<unknown>("cafe_export", { c: cafe, customer: active.customer });
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `privacy-request-${active.id}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!check(event.currentTarget)) return;
    void run("resolve", async () => {
      await call("cafe_close_case", { c: cafe, case_id: active.id, reason: values.reason.trim(), ...(corrects ? { corrected_name: values.name.trim() } : {}) });
      complete();
    });
  }

  return (
    <Panel title={privacyLabels[active.kind] ?? "Privacy request"} note={`${active.name}, received ${dateTime(active.at)} (IST)`} isOpen={isOpen} close={() => { if (!busy) close(); }}>
      {error && <Notice>{error}</Notice>}
      {active.kind === "access" && <VStack as="section" gap={3} hAlign="start">
        <Heading level={3}>Their data</Heading>
        <Text as="p" color="secondary">Download the file and send it to the customer.</Text>
        <Button label="Download customer data" isLoading={busy === "export"} isDisabled={busy === "resolve"} onClick={exportData} />
      </VStack>}
      <VStack as="section" gap={4}>
        <Heading level={3}>Close the request</Heading>
        <form method="post" noValidate onSubmit={resolve}>
          <VStack gap={4}>
            <FormLayout defaultOptionality="required">
              {corrects && <TextInput label="Corrected customer name" isRequired width="100%" autoComplete="off" value={values.name} status={status("name")} isDisabled={Boolean(busy)} onChange={(value) => set("name", limit(value, 100))} />}
              <TextArea label="What was done" isRequired width="100%" value={values.reason} status={status("reason")} isDisabled={Boolean(busy)} onChange={(value) => set("reason", limit(value, 240))} />
              {erases && <CheckboxInput label={active.kind === "withdraw" ? "Remove this customer’s name. Their contact details and online account are already gone." : "Remove this customer’s name, contact details and online account."} isRequired value={values.confirmed} status={status("confirmed")} isDisabled={Boolean(busy)} onChange={(value) => set("confirmed", value)} />}
            </FormLayout>
            <HStack><Button label="Close request" variant={erases ? "destructive" : "primary"} type="submit" isLoading={busy === "resolve"} isDisabled={busy === "export"} /></HStack>
          </VStack>
        </form>
      </VStack>
      <Text as="p" color="secondary">Reference {active.id}</Text>
    </Panel>
  );
}
