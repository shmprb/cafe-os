"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { call, type Claim, type Customer, type Sale } from "@/lib/api";
import { Notice, Status } from "@/components/loyalty/ui";
import { dateTime, interrupted, message, money, phoneNumber } from "@/components/loyalty/format";
import s from "./receipt.module.css";

function Line({ label, strong, children }: { label: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <HStack gap={3} hAlign="between" vAlign="start">
      <Text color="secondary">{label}</Text>
      <StackItem size="fill"><Text display="block" justify="end" weight={strong ? "bold" : undefined} hasTabularNumbers>{children}</Text></StackItem>
    </HStack>
  );
}

export function SaleDetail({ sale, cafe, owner, recoveryClaim, onBusy, onClose, onComplete }: {
  sale: Sale; cafe: string; owner: boolean; recoveryClaim?: string; onBusy: (busy: boolean) => void; onClose: () => void; onComplete: (message: string) => void;
}) {
  const [mode, setMode] = useState<"reverse" | "correct" | "">(recoveryClaim ? "correct" : "");
  const [reason, setReason] = useState("");
  const [phone, setPhone] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [claim, setClaim] = useState<Claim | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const phoneField = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const token = useRef<{ payload: string; req: string } | null>(null);
  const [claimDraft, setClaimDraft] = useState<{ customer: string; req: string } | null>(null);
  const claimId = claim?.status === "requested" ? claim.id : !claim ? recoveryClaim : undefined;
  const selectionLocked = Boolean(claimDraft || claim);
  const replacement = claim?.customer ?? customer?.id;

  useEffect(() => {
    if (!claimId || !owner) return;
    let disposed = false;
    let timer: number;
    async function check() {
      try {
        const response = await call<Claim>("cafe_claim", { claim: claimId, op: "status" });
        if (disposed) return;
        if (response.original !== sale.id) {
          setError("This approval is for a different sale.");
          return;
        }
        setClaim((current) => current && current.status !== "requested" ? current : response);
        if (response.status !== "requested") return;
      } catch (failure) {
        if (disposed) return;
        setError(message(failure));
      }
      timer = window.setTimeout(check, 2500);
    }
    void check();
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [claimId, owner, sale.id]);

  async function run(task: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(task);
    onBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(message(failure));
    } finally {
      lock.current = false;
      setBusy("");
      onBusy(false);
    }
  }

  function find(event: FormEvent) {
    event.preventDefault();
    const number = phoneNumber(phone);
    if (!number) {
      setPhoneError("Enter a 10-digit Indian mobile number.");
      phoneField.current?.focus();
      return;
    }
    setCustomer(null);
    void run("lookup", async () => {
      const match = await call<Customer | null>("cafe_find_loyalty_customer", { p_cafe: cafe, p_outlet: sale.o, p_phone: number });
      if (!match) throw new Error("No customer has joined with this mobile number. Check the number.");
      if (match.id === sale.customer) throw new Error("This customer is already on the receipt. Enter the correct customer’s number.");
      setCustomer(match);
    });
  }

  function requestApproval() {
    if (!customer?.linked || !sale.reward_version || lock.current) return;
    const request = claimDraft ?? { customer: customer.id, req: crypto.randomUUID() };
    setClaimDraft(request);
    void run("request", async () => {
      try {
        const response = await call<Claim>("cafe_request_reward", {
          c: cafe, o: sale.o, ...request, version: sale.reward_version, amount: sale.eligible, rule: sale.rule, original: sale.id,
        });
        setClaim(response);
        setClaimDraft(null);
      } catch (failure) {
        if (!interrupted(failure)) setClaimDraft(null);
        throw failure;
      }
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !reason.trim() || (mode === "correct" && (!replacement || (sale.spent > 0 && claim?.status !== "approved")))) return;
    const key = JSON.stringify([mode, reason.trim(), replacement, claim?.id]);
    const req = token.current?.payload === key ? token.current.req : crypto.randomUUID();
    token.current = { payload: key, req };
    void run(mode, async () => {
      if (mode === "reverse") {
        await call<string>("cafe_reverse_loyalty_sale", { c: cafe, sale: sale.id, reason: reason.trim(), req });
        onComplete(`Receipt ${sale.receipt} reversed. It stays in the list, marked Reversed.`);
      } else if (mode === "correct" && replacement) {
        await call<Sale>("cafe_correct", { c: cafe, sale: sale.id, reason: reason.trim(), req, customer: replacement, ...(claim?.status === "approved" ? { claim: claim.id } : {}) });
        onComplete(`Receipt ${sale.receipt} moved to the correct customer. The list shows both the original and the corrected sale.`);
      }
    });
  }

  const open = owner && sale.status === "completed";
  const working = Boolean(busy);
  const problem = error && <Notice>{error} {error.includes("two-step") && <Link href="/auth/mfa">Verify sign-in</Link>}</Notice>;
  const ready = Boolean(reason.trim()) && (mode !== "correct" || Boolean(replacement && (!sale.spent || claim?.status === "approved")));

  return (
    <VStack gap={6}>
      <div className={s.tray}><div className={s.shadow}>
        <VStack gap={4} className={s.paper}>
          <VStack gap={1} hAlign="center">
            <Text weight="semibold">{sale.outlet}</Text>
            <Heading level={2} justify="center" wordBreak="break-word">Receipt {sale.receipt}</Heading>
            <Text color="secondary" justify="center">{dateTime(sale.at)} (IST)</Text>
            <Status status={sale.status} />
          </VStack>
          <div className={s.rule} />
          <VStack gap={2}>
            <Line label="Customer">{sale.name}</Line>
            <Line label="Recorded by">{sale.actor}</Line>
          </VStack>
          <div className={s.rule} />
          <VStack gap={2}>
            <Line label="Paid subtotal" strong>{money(sale.eligible)}</Line>
            <Line label="Points earned" strong>+{sale.earned.toLocaleString("en-IN")}</Line>
            {sale.spent > 0 && <Line label={`Points used for ${sale.item}`} strong>−{sale.spent.toLocaleString("en-IN")}</Line>}
          </VStack>
          {(sale.reversed_at || sale.reason) && <>
            <div className={s.rule} />
            <VStack gap={2}>
              {sale.reversed_at && <Line label="Reversed">{dateTime(sale.reversed_at)} (IST)</Line>}
              {sale.reason && <Line label="Reason">{sale.reason}</Line>}
            </VStack>
          </>}
        </VStack>
      </div></div>
      {owner && (sale.previous || sale.replacement) && (
        <HStack gap={4} wrap="wrap">
          {sale.previous && <Link href={`/protected/transactions?sale=${sale.previous}`}>See the original sale</Link>}
          {sale.replacement && <Link href={`/protected/transactions?sale=${sale.replacement}`}>See the corrected sale</Link>}
        </HStack>
      )}
      {!mode && problem}
      {!mode && (
        <HStack gap={2} wrap="wrap">
          {open && <><Button label="Change customer" onClick={() => setMode("correct")} /><Button variant="destructive" label="Reverse points" onClick={() => setMode("reverse")} /></>}
          <Button variant="ghost" label="Close" isDisabled={working} onClick={onClose} />
        </HStack>
      )}
      {open && mode && (
        <>
          <Divider />
          <VStack gap={1}>
            <Heading level={3}>{mode === "reverse" ? "Reverse the points on this receipt" : "Move this receipt to the correct customer"}</Heading>
            <Text as="p" color="secondary">{mode === "reverse" ? "Check the original POS receipt first. This changes the loyalty points only, and the receipt stays in the history." : sale.spent > 0 ? "The original sale stays in the history. This sale used a reward, so the correct customer has to approve it again." : "The original sale stays in the history."}</Text>
          </VStack>
          {mode === "correct" && !recoveryClaim && (
            <form method="post" noValidate onSubmit={find}>
              <VStack gap={3} hAlign="start">
                <TextInput
                  ref={phoneField} label="Correct customer’s mobile number" width="100%" isRequired type="tel" inputMode="tel" autoComplete="off" value={phone}
                  isDisabled={working || selectionLocked} status={phoneError ? { type: "error", message: phoneError } : undefined}
                  onChange={(value) => { setPhone(value); setPhoneError(""); setCustomer(null); }}
                />
                <Button type="submit" label="Find customer" isLoading={busy === "lookup"} isDisabled={selectionLocked || (working && busy !== "lookup")} />
              </VStack>
            </form>
          )}
          {mode === "correct" && (customer || claim) && (
            <VStack gap={0.5}>
              <Text weight="semibold">{claim?.name ?? customer?.name}</Text>
              {customer && <Text color="secondary">Mobile ending {customer.last4}</Text>}
            </VStack>
          )}
          {mode === "correct" && customer && sale.spent > 0 && !claim && (customer.linked
            ? <HStack><Button label={claimDraft && !working ? "Retry same approval request" : "Request customer approval"} isLoading={busy === "request"} isDisabled={working && busy !== "request"} onClick={requestApproval} /></HStack>
            : <Notice tone="info">This customer has to link their account before they can approve the reward.</Notice>)}
          {mode === "correct" && claim && (
            <HStack gap={3} vAlign="center" wrap="wrap">
              <Status status={claim.status} />
              {claim.status === "requested" && <>
                <Text color="secondary">Expires {dateTime(claim.expires)} (IST)</Text>
                <Button size="sm" label="Cancel request" isDisabled={working} onClick={() => void run("cancel", async () => setClaim(await call<Claim>("cafe_claim", { claim: claim.id, op: "cancel" })))} />
              </>}
              {!recoveryClaim && !["requested", "approved"].includes(claim.status) && <Button size="sm" label="Choose again" onClick={() => { setClaim(null); setClaimDraft(null); }} />}
            </HStack>
          )}
          <form method="post" noValidate onSubmit={submit}>
            <VStack gap={4}>
              <TextArea label="Reason" width="100%" isRequired rows={3} htmlMaxLength={240} value={reason} isDisabled={working} onChange={(value) => setReason(value.slice(0, 240))} />
              {problem}
              <HStack gap={2} wrap="wrap">
                <Button type="submit" variant={mode === "reverse" ? "destructive" : "primary"} label={mode === "reverse" ? "Confirm reversal" : "Save correction"} isLoading={busy === mode} isDisabled={busy !== mode && (working || !ready)} />
                {selectionLocked || recoveryClaim
                  ? <Button label="Close" isDisabled={working} onClick={onClose} />
                  : <Button label="Keep as it is" isDisabled={working} onClick={() => { setMode(""); setCustomer(null); setPhone(""); setPhoneError(""); setReason(""); setError(""); }} />}
              </HStack>
            </VStack>
          </form>
        </>
      )}
    </VStack>
  );
}
