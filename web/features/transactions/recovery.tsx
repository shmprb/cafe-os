"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { MediaTheme } from "@astryxdesign/core/theme";
import { Dome } from "@/components/layout/brand";
import { PageHeader, PageSection } from "@/components/layout/page";
import { dateTime, dateIST, money, pointsText } from "@/components/loyalty/format";
import { failureText, NotLoaded, Notice } from "@/components/loyalty/ui";
import { step, useStepFocus } from "@/components/layout/step-focus";
import { BillOrders, countedAdvice, useBillOrders } from "@/features/checkout/bill-orders";
import { problem, report } from "@/features/owner/manage";
import s from "@/features/owner/objects.module.css";
import { ApiError, call, meaningOf, type Claim, type Outlet, type Sale } from "@/lib/api";
import { newId } from "@/lib/live";
import { limit } from "@/lib/validation/typed";
import { ReceiptFields } from "./receipt-fields";

export function Recovery({ cafe, outlets }: { cafe: string; outlets: Outlet[] }) {
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [notice, setNotice] = useState<{ text: string; given: boolean }>();
  const [version, setVersion] = useState(0);
  const [chosen, setChosen] = useState("");
  const area = useStepFocus();

  useEffect(() => {
    let stopped = false;
    void call<Claim[]>("cafe_recovery", { c: cafe }).then(
      (rows) => { if (!stopped) setClaims(rows); },
      (reason) => { if (!stopped) setFailure(reason); },
    );
    return () => { stopped = true; };
  }, [cafe, version]);

  function refresh() {
    setFailure(null);
    setVersion((current) => current + 1);
  }

  const current = claims?.find((claim) => claim.id === chosen) ?? claims?.[0];
  return (
    <VStack gap={8} ref={area}>
      <PageHeader title="Recovery" description={claims?.length ? "The customer approved a reward and no receipt is saved yet. If the checkout has stopped, check the POS, then choose what happened." : undefined}>
        <Button label="Refresh" onClick={refresh} />
      </PageHeader>
      {failure !== null && <NotLoaded failure={failure} retry={refresh} />}
      {notice && <VStack gap={3} key={notice.text} {...step}>
        <MediaTheme mode="dark"><div className={s.case}><Dome size={96} className={`${s.lid} ${notice.given ? s.lifted : s.closed}`} /></div></MediaTheme>
        <Notice tone="good">{notice.text}</Notice>
      </VStack>}
      {!claims && failure === null && <Spinner label="Loading approved rewards" />}
      {claims?.length === 0 && <EmptyState headingLevel={2} title="Nothing to settle" description="An approved reward appears here, with its points held, until its receipt is saved." />}
      {claims && claims.length > 1 && <VStack as="nav" aria-label="Rewards to settle">
        <List hasDividers header={`${claims.length} to settle`}>
          {claims.map((claim) => <ListItem
            key={claim.id} isSelected={claim.id === current?.id} onClick={() => setChosen(claim.id)}
            label={claim.name} description={<Text color="secondary">{claim.item.replace(" · ", ", ")}, {dateTime(claim.at)}</Text>}
          />)}
        </List>
      </VStack>}
      {/* Every case stays mounted: an unfinished one keeps its request for a safe retry. */}
      {claims?.map((claim) => <div key={claim.id} hidden={claim.id !== current?.id}><RecoveryCase claim={claim} daily={outlets.some((outlet) => outlet.id === claim.o && outlet.numbering === "daily")} done={(text, given) => {
        setClaims((rows) => rows?.filter((item) => item.id !== claim.id) ?? rows);
        setNotice({ text, given });
        refresh();
      }} /></div>)}
    </VStack>
  );
}

type ReceiptArgs = { c: string; o: string; customer: string; req: string; receipt_no: string; amount: number; rule: string; claim: string; series?: string; business_day?: string; orders?: string[]; apart?: string[] };

function RecoveryCase({ claim, daily, done }: { claim: Claim; daily: boolean; done: (text: string, given: boolean) => void }) {
  const [mode, setMode] = useState<"save" | "release" | "">("");
  const [receipt, setReceipt] = useState("");
  const [series, setSeries] = useState("");
  const [date, setDate] = useState(() => dateIST(new Date(claim.at)));
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [problems, setProblems] = useState<{ orders?: string; reason?: string; checked?: string }>({});
  const lock = useRef(false);
  const saved = useRef<ReceiptArgs | null>(null);
  const area = useStepFocus();
  const asked = useBillOrders(claim.c, claim.o, mode === "save" ? claim.customer : null);
  const advice = countedAdvice(asked);

  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || (mode === "save" && Boolean(claim.original))) return;
    if (mode === "save" && !receipt.trim()) {
      setError("Enter the POS receipt number.");
      event.currentTarget.querySelector("input")?.focus();
      return;
    }
    if (mode === "save" && daily && (!date || !/^[A-Z0-9_-]{1,20}$/.test(series))) {
      setError("Enter the POS business date and receipt series.");
      return;
    }
    if (!report(event.currentTarget, {
      orders: mode === "save" && !uncertain && !asked.isAnswered ? "Tick the orders on this bill, or say that it is another bill." : undefined,
      reason: mode === "release" && !reason.trim() ? "Say why the points are released." : undefined,
      checked: checked ? undefined : "Check the POS first, then tick this.",
    }, setProblems)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (mode === "release") {
        let status;
        try {
          status = await call<Claim>("cafe_claim", { claim: claim.id, op: "release", reason: reason.trim() });
        } catch (failure) {
          status = await call<Claim>("cafe_claim", { claim: claim.id, op: "status" }).catch(() => null);
          if (status?.status !== "released") throw failure;
        }
        done(`${pointsText(claim.cost)} released to ${claim.name}.`, false);
      }
      if (mode === "save") {
        const args = saved.current ?? {
          c: claim.c, o: claim.o, customer: claim.customer, req: newId(), receipt_no: receipt.trim(), amount: claim.amount, rule: claim.rule, claim: claim.id,
          ...(daily ? { series, business_day: date } : {}),
          ...asked.params(),
        };
        saved.current = args;
        let sale;
        try {
          sale = await call<Sale>("cafe_record_loyalty_sale", args);
        } catch (failure) {
          // Without a sign-in or access nothing can be asked, so what was typed stays as it is.
          if (!["unknown", "refused"].includes(meaningOf(failure))) throw failure;
          try {
            sale = await call<Sale | null>("cafe_result", { c: claim.c, req: args.req });
            setUncertain(false);
          } catch {
            setUncertain(true);
            throw new Error("It is not known whether the receipt was saved. Retry the same receipt: it cannot be saved twice.");
          }
          if (!sale) {
            // The answer about the orders may have to change, so what is sent next is put together again.
            if (failure instanceof ApiError && failure.code === "CHECK_ORDERS") {
              saved.current = null;
              await asked.live.check();
            }
            throw failure;
          }
        }
        done(`Receipt ${sale.receipt} saved for ${sale.name}.`, true);
      }
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function change(setter: (value: string) => void, value: string) {
    saved.current = null;
    setter(value);
  }

  const [item, size] = claim.item.split(" · ");
  function start(next: "save" | "release" | "") {
    setMode(next);
    setChecked(false);
    setProblems({});
    setError("");
  }

  const points = pointsText(claim.cost);
  return (
    <PageSection
      title={`${claim.name} approved a free ${item}${size ? ` (${size})` : ""}`}
      description={`${dateTime(claim.at)} (IST) at ${claim.outlet}. ${claim.original ? "The approval was for correcting an earlier receipt, and the correction was not finished." : "No receipt was saved after that."}`}
    >
      <MediaTheme mode="dark"><div className={s.case}><Dome size={96} className={`${s.lid} ${s.half}`} /></div></MediaTheme>
      <MetadataList orientation="horizontal">
        <MetadataListItem label="Points held">{claim.cost.toLocaleString("en-IN")}</MetadataListItem>
        <MetadataListItem label="Bill before GST">{money(claim.amount)}</MetadataListItem>
      </MetadataList>
      {error && <Notice>{error}</Notice>}
      <VStack ref={area}><VStack key={mode} role="group" aria-label={mode === "save" ? "Enter the POS receipt" : mode === "release" ? `Release ${points}` : "What happened"} {...step}>
      {!mode && <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
        <Card>
          <VStack gap={3} hAlign="start">
            <Heading level={3}>The free item was given</Heading>
            {claim.original ? <>
              <Text as="p" color="secondary">Open the earlier receipt and finish the correction with this approval.</Text>
              <Button label="Open original receipt" variant="primary" href={`/protected/transactions?sale=${claim.original}&claim=${claim.id}`} />
            </> : <>
              <Text as="p" color="secondary">Find the bill in the POS and enter its receipt number. This spends the held points and adds the points earned on the bill.</Text>
              <Button label="Enter POS receipt" variant="primary" onClick={() => start("save")} />
            </>}
          </VStack>
        </Card>
        <Card>
          <VStack gap={3} hAlign="start">
            <Heading level={3}>The free item was not given</Heading>
            <Text as="p" color="secondary">Release the {points}. {claim.name} can use them again.</Text>
            <Button label="Release points" onClick={() => start("release")} />
          </VStack>
        </Card>
      </Grid>}
      {mode && <form method="post" noValidate onSubmit={resolve}>
        <VStack gap={4} maxWidth={640}>
          <Heading level={3}>{mode === "save" ? "Enter the POS receipt" : `Release ${points}`}</Heading>
          {mode === "save" && <BillOrders
            asked={{ ...asked, choose(values) { saved.current = null; setProblems({ ...problems, orders: undefined }); asked.choose(values); } }}
            name={claim.name} problem={asked.isAnswered ? undefined : problems.orders} isDisabled={busy || uncertain}
          />}
          {advice && <Notice>{`${advice.title}. ${advice.text} To count the free ${item} as well, first reverse the order’s entry in Transactions, then enter this receipt here.`}</Notice>}
          {mode === "save"
            ? <ReceiptFields daily={daily} date={date} receipt={receipt} series={series} onDate={(value) => change(setDate, value)} onReceipt={(value) => change(setReceipt, value)} onSeries={(value) => change(setSeries, value)} disabled={busy || uncertain} />
            : <TextArea label="Reason for release" isRequired value={reason} status={problem(problems.reason)} isDisabled={busy} onChange={(value) => { setReason(limit(value, 240)); setProblems({ ...problems, reason: undefined }); }} />}
          <CheckboxInput
            label={mode === "save" ? `I checked that this POS receipt includes the free ${item}.` : "I checked the POS. The free item was not given."}
            value={checked} status={problem(problems.checked)} isDisabled={busy}
            onChange={(value) => { setChecked(value); setProblems({ ...problems, checked: undefined }); }}
          />
          <HStack gap={2}>
            <Button label={mode === "release" ? "Confirm release" : uncertain ? "Retry same receipt" : "Save receipt"} variant={mode === "save" ? "primary" : "destructive"} type="submit" isLoading={busy} isDisabled={mode === "save" && Boolean(advice)} />
            <Button label="Back" isDisabled={busy || uncertain} onClick={() => start("")} />
          </HStack>
        </VStack>
      </form>}
      </VStack></VStack>
    </PageSection>
  );
}
