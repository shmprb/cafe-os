"use client";
import { useRef, useState, type FormEvent } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Selector } from "@astryxdesign/core/Selector";
import type { TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { Rows } from "@/components/layout/rows";
import { PageHeader, PageSection } from "@/components/layout/page";
import { step, useStepFocus } from "@/components/layout/step-focus";
import { isEmail, useForm } from "@/features/owner/manage";
import { call } from "@/lib/api";
import { newId } from "@/lib/live";
import { contactPhone, limit } from "@/lib/validation/typed";
import { formatPaise, checkGstinFormat } from "./logic";

type Profile = {
  legal_name: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  gstin: string;
  updated_at: string;
};
type Plan = { code: string; name: string; monthly_paise: number };
type Business = {
  id: string;
  name: string;
  simulation_enabled: boolean;
  profile: Profile | null;
  review: { notes: string | null; status: string } | null;
  subscription: {
    status: string;
    plan_code: string;
    current_period_end: string;
  } | null;
  purchases: {
    id: string;
    created_at: string;
    plan_name: string;
    amount_paise: number;
  }[];
};
export type OwnerData = Business & {
  organisations: { id: string; name: string }[];
  plans: Plan[];
};
const day = (v: string) =>
  new Date(v).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

function useRecords<T>(initial: T, readOp: string) {
  const [data, setData] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const showToast = useToast();
  const lock = useRef(false);
  async function run(
    op: string,
    params: Record<string, unknown>,
    message: string,
    query: Record<string, unknown> = {},
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    let saved = false;
    try {
      if (op) {
        await call(op, params);
        saved = true;
      }
      setData(await call<T>(readOp, query));
      if (message) showToast({ body: message, uniqueID: "saved" });
      return true;
    } catch (e) {
      setError(
        saved
          ? "Saved, but this page did not update. Refresh it to see the latest details."
          : e instanceof Error
            ? e.message
            : "The change was not saved. Refresh the page and try again.",
      );
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { data, busy, run, error };
}

const states: Record<string, string> = {
  active: "Active",
  cancelled: "Cancelled",
  expired: "Ended",
};
const reviews: Record<string, string> = {
  pending: "Waiting for review",
  reviewed: "Reviewed",
  needs_changes: "Needs corrections",
};

const columns: TableColumn<Business["purchases"][number]>[] = [
  { key: "created_at", header: "Date (IST)", renderCell: (purchase) => day(purchase.created_at) },
  { key: "plan_name", header: "Simulated plan" },
  { key: "amount_paise", header: "Amount", align: "end", renderCell: (purchase) => <Text hasTabularNumbers>{formatPaise(purchase.amount_paise)}</Text> },
];

export function Subscription({ initial }: { initial: OwnerData }) {
  const { data: b, run, busy, error } = useRecords(initial, "cafe_owner_subscription");
  const c = b.id,
    sub = b.subscription;
  const retry = useRef<{ plan: string; c: string; id: string } | null>(null);
  const area = useStepFocus();
  // A first purchase needs the details, so they come first. The order holds while the page is open: nothing moves under the person saving them.
  const [opened, setOpened] = useState({ id: b.id, detailsFirst: !b.profile });
  if (opened.id !== b.id) setOpened({ id: b.id, detailsFirst: !b.profile });
  function act(
    action: string,
    message: string,
    args: Record<string, unknown> = {},
  ) {
    return run("cafe_" + action, { c, ...args }, message, { c });
  }

  async function purchase(plan: string) {
    if (!retry.current || retry.current.c !== c || retry.current.plan !== plan)
      retry.current = { c, plan, id: newId() };
    if (
      await act(
        "subscription_purchase",
        "Simulated purchase saved. No payment was taken.",
        { plan_code: plan, request_id: retry.current.id },
      )
    )
      retry.current = null;
  }

  const current = sub && (
    <div key="current" {...step}><PageSection title="Current simulated plan">
      <VStack gap={3} hAlign="start">
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="large" weight="semibold">{b.plans.find((p) => p.code === sub.plan_code)?.name ?? sub.plan_code}</Text>
          <Badge variant={sub.status === "active" ? "success" : "warning"} label={states[sub.status] ?? sub.status} />
        </HStack>
        <Text as="p" color="secondary">
          {sub.status === "expired" ? "Period ended" : "Period ends"} {day(sub.current_period_end)} (IST). It does not renew on its own.
        </Text>
        {sub.status === "active" && <Button label="Cancel plan" isDisabled={busy} onClick={() => void act("subscription_cancel", "Simulated plan cancelled.")} />}
        {sub.status === "cancelled" && <Button label="Reactivate plan" variant="primary" isDisabled={busy || !b.simulation_enabled} onClick={() => void act("subscription_reactivate", "Simulated plan reactivated.")} />}
      </VStack>
    </PageSection></div>
  );
  const plans = sub?.status !== "active" && <Plans key="plans" business={b} busy={busy} purchase={purchase} />;
  const details = <Details key="details" business={b} busy={busy} act={act} />;

  return (
    <VStack gap={8} ref={area}>
      <PageHeader title="Subscription" description="Changes here do not interrupt service at your outlets.">
        <Selector
          label="Organisation" width={260} isDisabled={busy} value={c}
          options={b.organisations.map((o) => ({ value: o.id, label: o.name }))}
          onChange={(value) => { if (value && value !== c) void run("", {}, "", { c: value }); }}
        />
      </PageHeader>
      {error && <Banner status="error" role="alert" title={error} />}
      <Banner
        status="info" title={`Local simulation is ${b.simulation_enabled ? "enabled" : "off"}`}
        description={b.simulation_enabled
          ? "You can rehearse a purchase here. No real payment is taken and nothing renews on its own."
          : "The founder can enable it so you can rehearse a purchase. No real payment is ever taken here and nothing renews on its own."}
      />
      <VStack key={c} gap={8}>
        {opened.detailsFirst ? [current, details, plans] : [current, plans, details]}
        <PageSection title="Purchase history">
          {b.purchases.length ? <Rows data={b.purchases} columns={columns} idKey="id" label="Simulated purchases" /> : <EmptyState title="No purchases yet" description="Each simulated purchase is listed here with its date and amount." />}
        </PageSection>
      </VStack>
    </VStack>
  );
}

type Act = (action: string, message: string, args?: Record<string, unknown>) => Promise<boolean | undefined>;

function Plans({ business: b, busy, purchase }: { business: OwnerData; busy: boolean; purchase: (plan: string) => Promise<void> }) {
  const [plan, setPlan] = useState(b.plans[0]?.code ?? "");

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void purchase(plan);
  }

  return (
    <PageSection title={b.subscription ? "Choose another plan" : "Choose a plan"}>
      <form noValidate onSubmit={submit}>
        <VStack gap={4}>
          <RadioList label="Monthly plans" isLabelHidden width="100%" value={plan} onChange={setPlan} isDisabled={busy}>
            {b.plans.map((p) => <RadioListItem key={p.code} value={p.code} label={p.name} endContent={<Text hasTabularNumbers>{formatPaise(p.monthly_paise)} a month</Text>} />)}
          </RadioList>
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Button label="Complete simulated purchase" variant="primary" type="submit" isDisabled={busy || !plan || !b.profile || !b.simulation_enabled} />
            <Text color="secondary">
              {!b.profile
                ? "Save your business details first."
                : !b.simulation_enabled
                  ? "Available once the founder enables local simulation."
                  : "No payment is taken."}
            </Text>
          </HStack>
        </VStack>
      </form>
    </PageSection>
  );
}

function Details({ business: b, busy, act }: { business: OwnerData; busy: boolean; act: Act }) {
  const profile = b.profile;
  const { values, set, status, check } = useForm({
    legal_name: profile?.legal_name ?? "", contact_email: profile?.contact_email ?? "", contact_phone: profile?.contact_phone ?? "",
    gstin: profile?.gstin ?? "", address: profile?.address ?? "",
  }, {
    legal_name: (value) => value.trim() ? undefined : "Enter the legal business name.",
    contact_email: (value) => isEmail(value) ? undefined : "Enter the full email address.",
    contact_phone: (value) => !value.trim() || contactPhone(value) ? undefined : "Enter a valid phone number or leave it blank.",
    gstin: (value) => { const gst = checkGstinFormat(value); return gst.ok ? undefined : gst.error; },
  });
  // After a save the fields show what was stored, in the same form, so the keyboard keeps its place.
  const [stored, setStored] = useState(profile?.updated_at);
  if (profile && profile.updated_at !== stored) {
    setStored(profile.updated_at);
    for (const name of ["legal_name", "contact_email", "contact_phone", "gstin", "address"] as const) set(name, profile[name] ?? "");
  }

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!check(e.currentTarget)) return;
    const gst = checkGstinFormat(values.gstin);
    if (!gst.ok) return;
    void act(
      "business_profile_save",
      "Business details saved." +
        (gst.value ? " The GSTIN format was checked only." : ""),
      { ...values, gstin: gst.value ?? "" },
    );
  }

  return (
    <PageSection
      title="Business details"
      description="The founder reviews these by hand. Saving a change starts the review again. Use fictional information only."
      actions={profile && <Badge variant={b.review?.status === "needs_changes" ? "warning" : "neutral"} label={reviews[b.review?.status ?? "pending"] ?? b.review?.status.replaceAll("_", " ")} />}
    >
      {b.review?.status === "needs_changes" && <Banner
        status="warning"
        title="The founder asked you to correct these details"
        description={b.review.notes ?? "No note was left. Check each field, then save to send them for review again."}
      />}
      <form noValidate onSubmit={save}>
        <VStack gap={4}>
          <FormLayout defaultOptionality="required">
            <TextInput label="Legal business name" isRequired width="100%" autoComplete="organization" value={values.legal_name} status={status("legal_name")} onChange={(value) => set("legal_name", limit(value, 120))} />
            <TextInput label="Contact email" type="email" isRequired width="100%" value={values.contact_email} status={status("contact_email")} onChange={(value) => set("contact_email", limit(value, 254))} />
            <TextInput label="Contact phone" type="tel" isOptional width="100%" value={values.contact_phone} status={status("contact_phone")} onChange={(value) => set("contact_phone", limit(value, 40))} />
            <TextInput label="GSTIN" isOptional width="100%" autoComplete="off" autoCapitalize="characters" hasSpellCheck={false} description="Only the format is checked, not the GST records." value={values.gstin} status={status("gstin")} onChange={(value) => set("gstin", limit(value.toUpperCase(), 32))} />
            <TextArea label="Address" isOptional width="100%" rows={2} value={values.address} onChange={(value) => set("address", limit(value, 400))} />
          </FormLayout>
          <HStack><Button label="Save business details" variant={profile ? "secondary" : "primary"} type="submit" isDisabled={busy} /></HStack>
        </VStack>
      </form>
    </PageSection>
  );
}
