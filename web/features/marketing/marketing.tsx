"use client";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { Star, type LucideProps } from "lucide-react";
import { AspectRatio } from "@astryxdesign/core/AspectRatio";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { DateTimeInput } from "@astryxdesign/core/DateTimeInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Field } from "@astryxdesign/core/Field";
import { FileInput } from "@astryxdesign/core/FileInput";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Icon } from "@astryxdesign/core/Icon";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack, Layout, LayoutContent, LayoutFooter, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Selector } from "@astryxdesign/core/Selector";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Tab as TabItem, TabList } from "@astryxdesign/core/TabList";
import type { TableColumn } from "@astryxdesign/core/Table";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { MediaTheme } from "@astryxdesign/core/theme";
import { Rows } from "@/components/layout/rows";
import { Dome } from "@/components/layout/brand";
import { PageHeader, PageSection } from "@/components/layout/page";
import { dateTime, money } from "@/components/loyalty/format";
import { step, useStepFocus } from "@/components/layout/step-focus";
import { call, meaningOf } from "@/lib/api";
import { newId } from "@/lib/live";
import { cleanCode, limit, wholeNumber } from "@/lib/validation/typed";
import { cardLook, LoyaltyCard, Share, Ticket, useProblems, Voucher, type Brand } from "./shared";
import s from "@/features/portal/portal.module.css";
const tabs = [
  "Campaigns", "Automations", "Results",
  "Feedback", "Vouchers and referrals", "Groups",
  "Loyalty card", "QR codes", "Senders",
] as const;
type Tab = (typeof tabs)[number];
const groups = {
  all: "All customers",
  welcome: "Joined in the last 24 hours",
  first: "One visit",
  repeat: "Two or more visits",
  inactive: "Away 30 days or more",
  birthday: "Birthday today",
  anniversary: "Anniversary today",
};
type Audience = keyof typeof groups;
const timing: Record<Audience, string> = {
  all: "",
  welcome: "Sent once to each customer after they join.",
  first: "Sent once to each customer after their first visit.",
  repeat: "Sent after each visit from the second one on.",
  inactive:
    "Sent once each time a customer has been away for 30 days.",
  birthday: "Sent once a year on the customer’s birthday, in India time.",
  anniversary: "Sent once a year on the customer’s anniversary, in India time.",
};
type Channel = "portal" | "sms" | "whatsapp";
const channels = {
  portal: "Customer account",
  sms: "SMS",
  whatsapp: "WhatsApp",
};
type Campaign = {
  id: string;
  title: string;
  channel: Channel;
  audience: Audience;
  recurring: boolean;
  starts: string;
  body: string;
  gift: string;
  header: string;
  active: boolean;
  completed: string | null;
  counts: Record<string, number>;
  used: number;
  cost: number | null;
  estimated: number;
};
type Dashboard = {
  brand: Brand;
  segments: Partial<
    Record<Audience, { total: number; sms: number; whatsapp: number }>
  >;
  referrals: number;
  earned: number;
  referralReviews: {
    code: string;
    gift: string;
    used: string;
    reversed: string;
    reason: string;
  }[];
  redeemed: string | null;
  ratings: { name: string; stars: number; written: string; note: string }[];
  campaigns: Campaign[];
};
type Save = (
  action: string,
  payload: object,
  notice: string,
) => Promise<boolean>;
/** What every form here needs: how to save, whether a save is running, and the last failure to show by its button. */
type Saver = { save: Save; busy: boolean; problem: ReactNode };
/** The places a review link may point to. The database refuses any other. */
const reviewLink = /^https:\/\/(g\.page|maps\.app\.goo\.gl|maps\.google\.com|search\.google\.com|www\.google\.com)\/[^\s\\]+$/;
const options = (from: Record<string, string>) =>
  Object.entries(from).map(([value, label]) => ({ value, label }));
function Figures({ list }: { list: [label: string, value: string | number][] }) {
  return (
    <Grid columns={{ minWidth: 140, max: 4 }} gap={4}>
      {list.map(([label, value]) => (
        <Card key={label}>
          <VStack gap={1}>
            <Text color="secondary">{label}</Text>
            <Text type="display-3" hasTabularNumbers>{value}</Text>
          </VStack>
        </Card>
      ))}
    </Grid>
  );
}
function Qr({ title, use, url }: { title: string; use: string; url: string }) {
  const [src, set] = useState("");
  useEffect(() => {
    void QRCode.toDataURL(url, { width: 640, margin: 4 }).then(set);
  }, [url]);
  return (
    <VStack gap={3}>
      <VStack gap={1}>
        <Heading level={3}>{title}</Heading>
        <Text as="p" color="secondary">{use}</Text>
      </VStack>
      <Card padding={0} maxWidth={240}>
        <AspectRatio ratio={1}>
          {src ? <Image src={src} alt={title + " QR code"} width={240} height={240} unoptimized /> : <Spinner label="Drawing the QR code" />}
        </AspectRatio>
      </Card>
      {src && <HStack><Button label="Download PNG" href={src} {...{ download: title + ".png" }} /></HStack>}
      <Share url={url} />
    </VStack>
  );
}
function Identity({ name, b, save, busy, problem }: { name: string; b: Brand } & Saver) {
  const [draft, set] = useState<Brand>({ ...b, ...cardLook(b) });
  const [file, pick] = useState<File | null>(null);
  const [error, fail] = useState("");
  const { keep, passes, status } = useProblems<"title" | "review">();
  const colour = useId();
  async function logo(file: File) {
    try {
      if (
        !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
        file.size > 5000000
      )
        throw Error();
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 48;
      const ctx = canvas.getContext("2d")!;
      const scale = 48 / Math.max(bitmap.width, bitmap.height);
      const w = bitmap.width * scale,
        h = bitmap.height * scale;
      ctx.drawImage(bitmap, (48 - w) / 2, (48 - h) / 2, w, h);
      bitmap.close();
      const logo = canvas.toDataURL();
      if (logo.length > 11000) throw Error();
      set((old) => ({ ...old, logo }));
      fail("");
    } catch {
      fail(
        "This logo cannot be used. Choose a simpler JPG, PNG or WebP file under 5 MB.",
      );
    }
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const { title, colour, logo, review, reward } = draft;
        if (!passes({
          ...(!title.trim() && { title: "Enter a program name." }),
          ...(review && !reviewLink.test(review) && { review: "Enter a Google link that starts with https://g.page/, https://maps.app.goo.gl/ or https://www.google.com/." }),
        })) return;
        void save(
          "brand",
          { title, colour, logo, review, reward },
          "Loyalty card and links saved.",
        );
      }}
    >
      <Grid columns={{ minWidth: 300, max: 2 }} gap={8}>
        <PageSection title="Card design">
          <FormLayout>
            <TextInput
              ref={keep("title")}
              label="Program name"
              isRequired
              value={draft.title}
              status={status("title")}
              onChange={(title) => set({ ...draft, title: limit(title, 60) })}
            />
            <Field
              label="Brand colour"
              inputID={colour}
              descriptionID={colour + "-help"}
              description="The text turns white or black, whichever is easier to read."
            >
              {/* Astryx has no colour picker, so this is the browser's own. */}
              <input
                id={colour}
                type="color"
                aria-describedby={colour + "-help"}
                value={draft.colour}
                onChange={(e) => set({ ...draft, colour: e.target.value })}
                style={{ width: "100%", height: "var(--size-element-lg)", padding: "var(--spacing-1)", border: "var(--border-width) solid var(--color-border-emphasized)", borderRadius: "var(--radius-element)", background: "var(--color-background-surface)" }}
              />
            </Field>
            <FileInput
              label="Logo"
              isOptional
              description="JPG, PNG or WebP under 5 MB. It is shown small."
              accept="image/png,image/jpeg,image/webp"
              value={file}
              status={error ? { type: "error", message: error } : undefined}
              onChange={(next) => {
                const chosen = Array.isArray(next) ? next[0] : next;
                pick(chosen ?? null);
                fail("");
                if (chosen) void logo(chosen);
              }}
            />
            {draft.logo && (
              <HStack>
                <Button label="Remove logo" onClick={() => { set({ ...draft, logo: "" }); pick(null); }} />
              </HStack>
            )}
            <TextInput
              ref={keep("review")}
              type="url"
              label="Google review link"
              isOptional
              description="Copy it from your Google Business Profile. Every customer sees the same review link, whatever rating they give."
              placeholder="https://g.page/r/…/review"
              value={draft.review}
              status={status("review")}
              onChange={(review) => set({ ...draft, review: limit(review.trim(), 500) })}
            />
          </FormLayout>
          {problem}
          <HStack><Button type="submit" variant="primary" label="Save loyalty card" isLoading={busy} /></HStack>
        </PageSection>
        <PageSection title="What customers see" description="The points here are a sample. Customers see their own.">
          <LoyaltyCard
            level={3}
            name={name}
            brand={draft}
            points={1200}
            member="Sample customer"
            goal={{ cost: 1500, item: "a sample reward" }}
            passed={[500]}
          />
        </PageSection>
      </Grid>
    </form>
  );
}
type Starts = React.ComponentProps<typeof DateTimeInput>["value"];
function Composer({
  auto,
  d,
  close,
  save,
  busy,
  problem,
}: {
  auto: boolean;
  d: Dashboard;
  close: () => void;
} & Saver) {
  const [channel, setChannel] = useState<Channel>("portal");
  const [audience, setAudience] = useState<Audience>(auto ? "welcome" : "all");
  const [paise, price] = useState("0");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [gift, setGift] = useState("");
  const [template, setTemplate] = useState("");
  const [starts, setStarts] = useState<Starts>();
  const [badStart, setBadStart] = useState(false);
  const { keep, passes, status } = useProblems<"title" | "body" | "channel" | "template" | "rate" | "starts">();
  const rate = wholeNumber(paise || "0");
  const n =
    d.segments[audience]?.[channel === "portal" ? "total" : channel] || 0;
  const header =
    channel === "sms"
      ? d.brand.sms_header
      : channel === "whatsapp"
        ? d.brand.wa_header
        : "";
  // One id for this form, whatever is changed in it, so one form can never send two campaigns.
  const [id] = useState(newId);
  const form = useId();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const sent = channel !== "portal";
    if (!passes({
      ...(!title.trim() && { title: "Enter a campaign name." }),
      ...(!body.trim() && { body: "Write the message." }),
      ...(sent && !header && { channel: "Save the " + channels[channel] + " header in Senders first." }),
      ...(sent && !/^[a-zA-Z0-9_]+$/.test(template) && { template: "Use letters, digits and underscores only." }),
      ...(sent && (rate === null || rate > 100000) && { rate: "Enter a whole number of paise, from 0 to 1,00,000." }),
      ...(badStart && { starts: "Enter a full date and time, or clear the field." }),
    })) return;
    const details = {
      title,
      body,
      gift,
      template: sent ? template : "",
      rate: sent ? rate : 0,
      channel,
      audience,
      recurring: auto,
      starts: starts
        ? new Date(starts.slice(0, 16) + ":00+05:30").toISOString()
        : null,
    };
    await save("create", { id, ...details }, auto ? "Automation enabled." : "Campaign scheduled.");
  }
  const voucher = (
    <Voucher
      title={title || "Campaign name"}
      body={body || "Your message"}
      gift={gift}
      code={gift.trim() ? "SAMPLE CODE" : null}
    />
  );
  return (
    <Dialog isOpen onOpenChange={(open) => { if (!open && !busy) close(); }} purpose="form" width={920} maxHeight="90dvh">
      <Layout
        defaultHasDividers
        header={<DialogHeader title={auto ? "New automation" : "New campaign"} onOpenChange={() => { if (!busy) close(); }} />}
        content={
          <LayoutContent>
            <form id={form} noValidate onSubmit={submit}>
              <Grid columns={{ minWidth: 280, max: 2 }} gap={8}>
                <FormLayout>
                  <TextInput
                    ref={keep("title")}
                    label="Campaign name"
                    isRequired
                    description="Customers see this as the heading in their account."
                    value={title}
                    status={status("title")}
                    onChange={(value) => setTitle(limit(value, 60))}
                  />
                  <TextArea
                    ref={keep("body")}
                    label="Message"
                    isRequired
                    value={body}
                    maxLength={360}
                    status={status("body")}
                    onChange={(value) => setBody(limit(value, 360))}
                  />
                  <TextInput
                    label="One-use reward"
                    isOptional
                    description="Each customer gets a code in their account. Mark it used in Vouchers and referrals."
                    placeholder="Free dessert"
                    value={gift}
                    onChange={(value) => setGift(limit(value, 80))}
                  />
                  <Selector
                    label={auto ? "Send when" : "Send to"}
                    description={auto ? timing[audience] : undefined}
                    value={audience}
                    options={options(groups).filter(({ value }) => !auto || value !== "all")}
                    onChange={(value) => setAudience(value as Audience)}
                  />
                  <Selector
                    ref={keep("channel")}
                    label="Send by"
                    status={status("channel")}
                    value={channel}
                    options={options(channels)}
                    onChange={(value) => setChannel(value as Channel)}
                  />
                  {channel !== "portal" && (
                    <>
                      <Banner
                        status={header ? "info" : "warning"}
                        title={
                          header
                            ? "SMS and WhatsApp messages stay in preview until a provider is enabled."
                            : "Save the " +
                              channels[channel] +
                              " header in Senders first. Messages stay in preview until a provider is enabled."
                        }
                      />
                      <TextInput
                        ref={keep("template")}
                        label={channel === "sms" ? "MSG91 template ID" : "WhatsApp template name"}
                        isRequired
                        autoComplete="off"
                        hasSpellCheck={false}
                        value={template}
                        status={status("template")}
                        onChange={(value) => setTemplate(limit(value, 100))}
                      />
                      <TextInput
                        ref={keep("rate")}
                        label="Estimated paise per message"
                        inputMode="numeric"
                        value={paise}
                        status={status("rate")}
                        onChange={(value) => price(limit(value, 20))}
                      />
                    </>
                  )}
                  <DateTimeInput
                    ref={keep("starts")}
                    label="Start time in India"
                    isOptional
                    hasClear
                    description="Leave blank to send at the next scheduled check."
                    value={starts}
                    status={status("starts")}
                    onChange={setStarts}
                    onEntryErrorChange={(entry) => setBadStart(!!entry)}
                  />
                </FormLayout>
                <PageSection title="What customers see">
                  <MediaTheme mode="dark">
                    <VStack padding={5} gap={4} className={`${s.stage} ${s.show}`}>
                      {channel !== "portal" && (
                        <>
                          <Text color="secondary">{channels[channel]}{channel === "sms" && " from " + (header || "a header you have not saved")}</Text>
                          <MediaTheme mode="light">
                            <Ticket>
                              {channel === "whatsapp" && <Text weight="semibold">{header || "Header not set"}</Text>}
                              <Text as="p">{body || "Your message"}</Text>
                            </Ticket>
                          </MediaTheme>
                        </>
                      )}
                      {(channel === "portal" || gift.trim()) && (
                        <>
                          <Text color="secondary">{channel === "portal" ? "In their account" : "In their account, once it is sent"}</Text>
                          <MediaTheme mode="light">{voucher}</MediaTheme>
                        </>
                      )}
                    </VStack>
                  </MediaTheme>
                  <MetadataList>
                    <MetadataListItem label={auto ? "Match now" : "Can get it now"}>{n}</MetadataListItem>
                    <MetadataListItem label="Estimated per run">{rate === null ? "Enter whole paise" : money(rate * n * (channel === "portal" ? 0 : 1))}</MetadataListItem>
                  </MetadataList>
                  <Text as="p" color="secondary">
                    The list is checked again when it is sent. SMS and WhatsApp go
                    only to customers who opted in to each one.
                  </Text>
                </PageSection>
              </Grid>
            </form>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <VStack gap={3}>
              {problem}
              <HStack gap={2} hAlign="end">
                <Button label="Cancel" isDisabled={busy} onClick={close} />
                <Button type="submit" form={form} variant="primary" label={auto ? "Enable automation" : "Schedule campaign"} isLoading={busy} />
              </HStack>
            </VStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
function state(q: Campaign): [string, "neutral" | "warning" | "info" | "success"] {
  if (q.completed) return ["Finished", "neutral"];
  if (!q.active) return ["Paused", "warning"];
  if (new Date(q.starts) > new Date()) return ["Scheduled", "info"];
  return [q.recurring ? "Running" : "Due", "success"];
}
const counted: Record<string, string> = { portal: "in accounts", unknown: "not confirmed" };
function Campaigns({ list, save, busy }: { list: Campaign[] } & Omit<Saver, "problem">) {
  const columns: TableColumn<Campaign>[] = [
    { key: "title", header: "Campaign", width: { type: "proportional", value: 2, minWidth: 220 }, renderCell: (q) => (
      <VStack gap={0.5}>
        <Text weight="semibold">{q.title}</Text>
        <Text color="secondary">{q.body}</Text>
        {q.gift && <Text>Reward: {q.gift}</Text>}
      </VStack>
    ) },
    { key: "audience", header: "Sent to", renderCell: (q) => (
      <VStack gap={0.5}>
        <Text>{groups[q.audience]}</Text>
        <Text color="secondary">{channels[q.channel]}</Text>
      </VStack>
    ) },
    { key: "starts", header: "Starts (IST)", renderCell: (q) => dateTime(q.starts) },
    { key: "counts", header: "Messages", renderCell: (q) => (
      <VStack gap={0.5}>
        {Object.entries(q.counts).map(([k, v]) => <Text key={k}>{v} {counted[k] ?? k}</Text>)}
        {!Object.keys(q.counts).length && <Text>None yet</Text>}
      </VStack>
    ) },
    { key: "used", header: "Used", align: "end", renderCell: (q) => <Text hasTabularNumbers>{q.used}</Text> },
    { key: "cost", header: "Cost", renderCell: (q) => q.channel === "portal" ? "No message charge" : (
      <VStack gap={0.5}>
        <Text>{money(q.estimated)} estimated</Text>
        <Text color="secondary">{q.cost === null ? "Awaiting provider charges" : money(q.cost) + " reported"}</Text>
      </VStack>
    ) },
    { key: "active", header: "Status", renderCell: (q) => {
      const [label, variant] = state(q);
      return <Badge variant={variant} label={label} />;
    } },
    { key: "id", header: "Action", renderCell: (q) => !q.completed && (
      <Button
        size="sm"
        label={(q.active ? "Pause " : "Resume ") + q.title}
        isDisabled={busy}
        onClick={() =>
          void save(
            q.active ? "pause" : "resume",
            { id: q.id },
            q.active ? "Campaign paused." : "Campaign resumed.",
          )
        }
      >
        {q.active ? "Pause" : "Resume"}
      </Button>
    ) },
  ];
  return (
    <>
      <Rows data={list} columns={columns} idKey="id" verticalAlign="top" label="Campaigns" />
      <Text as="p" color="secondary">
        Preview messages are not sent. Accepted means the provider received the
        request. Delivery and final costs depend on provider reports.
      </Text>
    </>
  );
}
const FilledStar = (props: LucideProps) => <Star {...props} fill="currentColor" />;
/** What one guest wrote, as a comment card. */
function CommentCard({ name, stars, written, note }: Dashboard["ratings"][number]) {
  return (
    <Card role="article" aria-label={name + ", " + stars + " of 5"} height="100%">
      <VStack gap={4} height="100%" vAlign="between">
        <VStack gap={3}>
          <HStack gap={2} vAlign="center">
            <HStack gap={0.5} aria-hidden="true">
              {[1, 2, 3, 4, 5].map((i) => <Icon key={i} icon={i <= stars ? FilledStar : Star} size="sm" color={i <= stars ? "primary" : "secondary"} />)}
            </HStack>
            <Text weight="semibold" hasTabularNumbers>{stars} of 5</Text>
          </HStack>
          <Text as="p" type={note ? "large" : "body"} color={note ? "primary" : "secondary"}>{note || "No comment"}</Text>
        </VStack>
        <VStack>
          <Text weight="semibold">{name}</Text>
          <Text color="secondary">{dateTime(written)}</Text>
        </VStack>
      </VStack>
    </Card>
  );
}
function Redeem({ save, busy, redeemed }: Omit<Saver, "problem"> & { redeemed: string }) {
  const [code, set] = useState("");
  const [used, setUsed] = useState("");
  const { keep, passes, status } = useProblems<"code">();
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!passes(/^[A-Fa-f0-9]{12}$/.test(code) ? {} : { code: "Enter all 12 characters: digits and the letters A to F." })) return;
        void save("redeem", { code }, "Redeemed.").then((ok) => {
          if (ok) { set(""); setUsed(code.toUpperCase()); }
        });
      }}
    >
      <PageSection title="Redeem a voucher" description="For campaign and referral vouchers. Check the reward with the customer before you mark it used.">
        <TextInput
          ref={keep("code")}
          label="Voucher code"
          isRequired
          autoComplete="off"
          autoCapitalize="characters"
          hasSpellCheck={false}
          value={code}
          status={status("code")}
          onChange={(value) => set(limit(cleanCode(value), 12))}
        />
        <HStack><Button type="submit" variant="primary" label="Mark as used" isLoading={busy} /></HStack>
        {redeemed && (
          <Ticket
            key={used}
            role="status"
            isTorn
            stub={<><Text type="code" size="2xl" weight="semibold" color="secondary">{used}</Text><Text color="secondary">Used. This code cannot be used again.</Text></>}
          >
            <Text size="lg" weight="semibold">{"Redeemed: " + redeemed}</Text>
          </Ticket>
        )}
      </PageSection>
    </form>
  );
}
function ReferralReward({ d, save, busy }: { d: Dashboard } & Omit<Saver, "problem">) {
  const [reward, set] = useState(d.brand.reward);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const { title, colour, logo, review } = d.brand;
        void save("brand", { title, colour, logo, review, reward }, "Referral settings saved.");
      }}
    >
      <PageSection title="Refer a friend">
        <MetadataList>
          <MetadataListItem label="Friends joined">{d.referrals}</MetadataListItem>
          <MetadataListItem label="Qualifying purchases">{d.earned}</MetadataListItem>
        </MetadataList>
        <TextInput
          label="Reward for each person"
          isOptional
          description="Customers can invite friends after a purchase. Each person gets a voucher on the friend’s first paid visit. Clear the reward to stop new referrals."
          placeholder="Free starter"
          value={reward}
          onChange={(value) => set(limit(value, 80))}
        />
        <HStack><Button type="submit" label="Save referral reward" isLoading={busy} /></HStack>
        {reward.trim() && (
          <VStack gap={2}>
            <Text color="secondary">What each person gets in their account</Text>
            <Voucher title="Friend reward" body={null} gift={reward} code="SAMPLE CODE" />
          </VStack>
        )}
      </PageSection>
    </form>
  );
}
function Senders({ b, name, save, busy, problem }: { b: Brand; name: string } & Saver) {
  const [sms, setSms] = useState(b.sms_header);
  const [wa, setWa] = useState(b.wa_header);
  const { keep, passes, status } = useProblems<"sms">();
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!passes(!sms || /^[A-Z0-9]{6}$/.test(sms) ? {} : { sms: "Use six capital letters or digits." })) return;
        void save("channels", { sms_header: sms, wa_header: wa }, "Headers saved for new campaigns.");
      }}
    >
      <Grid columns={{ minWidth: 300, max: 2 }} gap={8}>
        <PageSection title="Message senders" description="Use the details your provider approved. Saving a header here does not register it.">
          <Banner status="info" title="SMS and WhatsApp messages stay in preview until a provider is enabled." />
          <FormLayout>
            <TextInput
              ref={keep("sms")}
              label="SMS sender header"
              isOptional
              description="Six capital letters or digits. It must match the sender and approved SMS template in MSG91."
              autoCapitalize="characters"
              hasSpellCheck={false}
              value={sms}
              status={status("sms")}
              onChange={(value) => setSms(limit(value, 6))}
            />
            <TextInput
              label="WhatsApp template header"
              isOptional
              description="Use a Meta template with a text header and a body variable. Provider passwords and keys stay on the private server."
              placeholder={name}
              value={wa}
              onChange={(value) => setWa(limit(value, 60))}
            />
          </FormLayout>
          {problem}
          <HStack><Button type="submit" variant="primary" label="Save headers" isLoading={busy} /></HStack>
        </PageSection>
      </Grid>
    </form>
  );
}
/** Whether the saved campaign is what was just sent. Without a start it began when it was saved. */
function sameCampaign(kept: Campaign, sent: object) {
  return Object.entries(sent).every(([name, value]) => {
    const saved = kept[name as keyof Campaign] as unknown;
    if (name === "starts") return value === null || new Date(value as string).getTime() === new Date(saved as string).getTime();
    return typeof value === "string" ? value.trim() === saved : value === saved;
  });
}
type Group = { key: string; label: string; total: number; sms: number; whatsapp: number };
const groupColumns: TableColumn<Group>[] = [
  { key: "label", header: "Group", renderCell: (g) => <Text weight="semibold">{g.label}</Text> },
  ...(["total", "sms", "whatsapp"] as const).map((key) => ({
    key,
    header: { total: "Customers", sms: "SMS", whatsapp: "WhatsApp" }[key],
    align: "end" as const,
    renderCell: (g: Group) => <Text hasTabularNumbers>{g[key]}</Text>,
  })),
];
const empty = {
  Results: ["No results yet", "They appear here after the first campaign runs."],
  Automations: ["No automations yet", "Create one for a birthday, a second visit or a customer who has been away for 30 days."],
  Campaigns: ["No campaigns yet", "Create one to send a message to a group of customers, with a one-use reward if you want."],
};
export function Marketing({ cafe, name }: { cafe: string; name: string }) {
  const [tab, select] = useState<Tab>("Campaigns");
  const [data, set] = useState<Dashboard>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [redeemed, show] = useState("");
  const toast = useToast();
  const [open, toggle] = useState(false);
  const area = useStepFocus();
  useEffect(() => {
    let active = true;
    void call<Dashboard>("cafe_marketing", {
      c: cafe,
      action: "read",
      payload: {},
    })
      .then((x) => {
        if (active) set(x);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [cafe]);
  const save: Save = async (action, payload, msg) => {
    if (busy) return false;
    lock(true);
    fail("");
    show("");
    const send = (action: string, payload: object) => call<Dashboard>("cafe_marketing", { c: cafe, action, payload });
    function saved(next: Dashboard) {
      set(next);
      if (next.redeemed) show(next.redeemed);
      else toast({ body: msg });
      if (action === "create") toggle(false);
      return true;
    }
    try {
      return saved(await send(action, payload));
    } catch (e) {
      const meaning = meaningOf(e);
      if (meaning === "signed_out" || meaning === "two_step") return false;
      // A campaign carries its own ID, so after a lost reply or a refused repeat the list shows whether it was saved.
      const now = meaning === "unknown" || action === "create" ? await send("read", {}).catch(() => null) : null;
      const kept = action === "create" && now?.campaigns.find((q) => "id" in payload && q.id === payload.id);
      if (now && kept) {
        if (sameCampaign(kept, payload)) return saved(now);
        set(now);
        toggle(false);
        fail(`“${kept.title}” was already saved on an earlier try, without your later changes. If they matter, pause it and create a new one.`);
        return false;
      }
      if (now) set(now);
      fail(e instanceof Error ? e.message : "Not saved. Try again.");
      return false;
    } finally {
      lock(false);
    }
  };
  function go(next: Tab) {
    select(next);
    toggle(false);
    show("");
    fail("");
  }
  const d = data;
  const auto = tab === "Automations";
  const results = tab === "Results";
  const list =
    d?.campaigns.filter((q) => results || q.recurring === auto) || [];
  const base =
    typeof window === "undefined"
      ? ""
      : window.location.origin + "/my?c=" + cafe;
  const b = d?.brand;
  const reviews = d?.referralReviews ?? [];
  const problem = error && <Banner status="error" role="alert" title={error} />;
  // These screens show a failure beside the button that caused it.
  const beside = d && (open || tab === "Loyalty card" || tab === "Senders");
  const saver = { save, busy, problem };
  return (
    <VStack gap={6} ref={area}>
      <PageHeader title="Marketing">
        <Button label="Refresh" isLoading={busy && !open} onClick={() => void save("read", {}, "Updated.")} />
      </PageHeader>
      <TabList role="tablist" aria-label="Marketing tools" edge="outset" hasDivider value={tab} onChange={(next) => go(next as Tab)}>
        {tabs.map((t) => <TabItem key={t} value={t} label={t} panelId="marketing-panel" />)}
      </TabList>
      <VStack id="marketing-panel" role="tabpanel" aria-label={tab} gap={8} {...step}>
        {!beside && problem}
        {!d && !error && <Spinner label="Loading marketing" />}
        {d && b && (
          <>
            {reviews.length > 0 && (
              <Banner
                status="warning"
                role="alert"
                title={
                  reviews.length === 1
                    ? "1 used referral voucher needs manual review"
                    : reviews.length + " used referral vouchers need manual review"
                }
                description={tab === "Vouchers and referrals" ? (
                  <VStack gap={2}>
                    <Text as="p" color="inherit">The qualifying sales were reversed. Check each reward against the till before you correct anything. These vouchers stay used.</Text>
                    <List hasDividers edge="flush">
                      {reviews.map((v) => (
                        <ListItem
                          key={v.code}
                          label={<Text weight="semibold" color="inherit"><Text type="code" color="inherit">{v.code}</Text> {v.gift}</Text>}
                          description={
                            <VStack>
                              <Text color="inherit">Used {dateTime(v.used)}</Text>
                              <Text color="inherit">Reversed {dateTime(v.reversed)}: {v.reason}</Text>
                            </VStack>
                          }
                        />
                      ))}
                    </List>
                  </VStack>
                ) : undefined}
                endContent={tab !== "Vouchers and referrals" && <Button size="sm" label={`Review vouchers (${reviews.length})`} onClick={() => go("Vouchers and referrals")} />}
              />
            )}
            {(tab === "Campaigns" || auto || results) && (
              <PageSection
                title={results ? "All campaigns and automations" : auto ? "Sent when something happens" : "Sent once"}
                actions={!results && <Button variant="primary" label={auto ? "New automation" : "New campaign"} onClick={() => { fail(""); toggle(true); }} />}
              >
                {results && (
                  <Figures list={[
                    ["Campaigns", list.length],
                    ["Rewards used", list.reduce((n, q) => n + q.used, 0)],
                    ["Estimated cost", money(list.reduce((n, q) => n + q.estimated, 0))],
                  ]} />
                )}
                {list.length ? <Campaigns list={list} save={save} busy={busy} /> : <EmptyState icon={<Dome size={56} />} title={empty[tab as keyof typeof empty][0]} description={empty[tab as keyof typeof empty][1]} />}
                {open && <Composer auto={auto} d={d} close={() => { toggle(false); fail(""); }} {...saver} />}
              </PageSection>
            )}
            {tab === "Loyalty card" && <Identity name={name} b={b} {...saver} />}
            {tab === "Groups" && (
              <PageSection title="Customer groups" description="Counted from visits and saved dates each time this page loads. A customer can be in several.">
                <Rows
                  label="Customer groups"
                  data={Object.entries(groups).map(([key, label]) => {
                    const s = d.segments[key as Audience];
                    return { key, label, total: s?.total || 0, sms: s?.sms || 0, whatsapp: s?.whatsapp || 0 };
                  })}
                  columns={groupColumns}
                  idKey="key"
                />
                <Text as="p" color="secondary">SMS and WhatsApp count only the customers who opted in to each.</Text>
              </PageSection>
            )}
            {tab === "Feedback" && (
              <>
                <PageSection title="What customers told you" description={d.ratings.length ? "Latest 100 ratings, one for each customer each day." : undefined}>
                  {d.ratings.length ? (
                    <>
                      <Figures list={[
                        ["Average out of 5", (d.ratings.reduce((n, r) => n + r.stars, 0) / d.ratings.length).toFixed(1)],
                        ["Latest ratings", d.ratings.length],
                      ]} />
                      <Grid columns={{ minWidth: 260, max: 3 }} gap={4}>
                        {d.ratings.map((r) => <CommentCard key={r.written} {...r} />)}
                      </Grid>
                    </>
                  ) : (
                    <EmptyState icon={<Dome size={56} />} title="No feedback yet" description="Customers can rate a visit from their account or your feedback QR code." />
                  )}
                </PageSection>
                <PageSection title="Google reviews" description="Every customer can write an honest review on Google. Private feedback stays here.">
                  <HStack gap={2} wrap="wrap">
                    {b.review && <Button label="Check review link" href={b.review} target="_blank" rel="noreferrer" />}
                    <Button label={b.review ? "Change review link" : "Add review link"} onClick={() => go("Loyalty card")} />
                  </HStack>
                </PageSection>
              </>
            )}
            {tab === "Vouchers and referrals" && (
              <Grid columns={{ minWidth: 300, max: 2 }} gap={8}>
                <Redeem save={save} busy={busy} redeemed={redeemed} />
                <ReferralReward d={d} save={save} busy={busy} />
              </Grid>
            )}
            {tab === "QR codes" && (
              <PageSection title="QR codes" description="New customers sign in, then enter the invitation code staff give them. Phones can open these links only if this site’s address is reachable from the phone.">
                <Grid columns={{ minWidth: 240, max: 3 }} gap={8}>
                  <Qr title="Join loyalty" use="For the counter and the menu." url={base + "&focus=join"} />
                  <Qr title="Leave feedback" use="Private. Only owners see it." url={base + "&focus=feedback"} />
                  {b.review ? (
                    <Qr title="Review on Google" use="Public, on your Google profile." url={b.review} />
                  ) : (
                    <VStack gap={3}>
                      <VStack gap={1}>
                        <Heading level={3}>Review on Google</Heading>
                        <Text as="p" color="secondary">Save your Google review link to get a QR code for it.</Text>
                      </VStack>
                      <HStack><Button label="Add review link" onClick={() => go("Loyalty card")} /></HStack>
                    </VStack>
                  )}
                </Grid>
              </PageSection>
            )}
            {tab === "Senders" && <Senders b={b} name={name} {...saver} />}
          </>
        )}
      </VStack>
    </VStack>
  );
}
