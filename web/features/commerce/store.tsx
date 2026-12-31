import type { CSSProperties, ReactNode } from "react";
import { create } from "qrcode";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible, CollapsibleGroup } from "@astryxdesign/core/Collapsible";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Section } from "@astryxdesign/core/Section";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { MediaTheme } from "@astryxdesign/core/theme";
import { Dome } from "@/components/layout/brand";
import { LANDING_PLANS, formatPaise } from "./logic";
import { questions } from "./listing";
import { Demo, Stage } from "./demo";
import { Enquiry } from "./enquiry";
import s from "./store.module.css";
import { OrderTicket, Outlets, Planner } from "./play";

const steps = [
  ["Set it up", "Verify your email, add your outlets and staff, then set the points rate and the free items."],
  ["Record the bill", "Ask the customer for their mobile number. Enter the bill amount and the receipt number from your billing system."],
  ["Give the reward", "The customer approves it on their own phone. The points are deducted when you save the receipt."],
];

// A real, scannable code, grouped by diagonal so it can assemble itself corner to corner.
function TableCode() {
  const { size, data } = create("Maître sample: Table 4", { errorCorrectionLevel: "M" }).modules;
  const lines = Array.from({ length: size * 2 - 1 }, () => "");
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) lines[x + y] += `M${x} ${y}h1.02v1.02h-1.02z`;
  return (
    <svg className={s.code} viewBox={`-3 -3 ${size + 6} ${size + 6}`} role="img" aria-label="Sample table QR code">
      {lines.map((path, i) => path && <path key={i} d={path} style={{ "--i": i / lines.length } as CSSProperties} />)}
    </svg>
  );
}

function Band({ id, muted, children }: { id?: string; muted?: boolean; children: ReactNode }) {
  return (
    <Section id={id} className={s.band} variant={muted ? "muted" : "transparent"} padding={6} paddingBlock={10}>
      <VStack hAlign="center"><VStack gap={8} width="100%" maxWidth={1080}>{children}</VStack></VStack>
    </Section>
  );
}

function Title({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <VStack gap={2} maxWidth={640}>
      <Heading level={2} type="display-3">{title}</Heading>
      {children && <Text as="p" type="large" weight="normal" color="secondary">{children}</Text>}
    </VStack>
  );
}

export function Storefront() {
  return (
    <>
      <AppShell
        height="auto"
        variant="section"
        topNav={
          <TopNav
            label="Explore"
            heading={<TopNavHeading logo={<Dome />} heading="Maître" headingHref="/" />}
            endContent={<Button label="Sign in" href="/auth/login" />}
          >
            <TopNavItem as="a" label="Rewards" href="#rewards" />
            <TopNavItem as="a" label="Table orders" href="#tables" />
            <TopNavItem as="a" label="Marketing" href="#marketing" />
            <TopNavItem as="a" label="Pricing" href="#pricing" />
            <TopNavItem as="a" label="Questions" href="#faq" />
          </TopNav>
        }
      >
        <Stage>
          <VStack className={s.pitch} gap={5} hAlign="center">
            <VStack gap={3} hAlign="center" maxWidth={760}>
              <Heading level={1} type="display-1" className={s.headline} justify="center" textWrap="balance">Loyalty points for your regulars</Heading>
              <Text as="p" type="large" weight="normal" color="secondary" justify="center" textWrap="balance">For restaurants in India. Record points, give free items and take orders from the table, beside the billing system you already use.</Text>
            </VStack>
            <HStack gap={3} wrap="wrap" hAlign="center">
              <Button label="Create your account" variant="primary" size="lg" href="/auth/sign-up" />
              <Button as="a" label="Contact us" size="lg" href="#contact" data-topic="Demo" />
            </HStack>
            <Text color="secondary" justify="center">Owners can sign up with a verified email.</Text>
          </VStack>
          <Demo />
        </Stage>

        <Band id="rewards" muted>
          <Title title="What a regular earns">You set the points rate and choose the free items. Move the sliders to match your restaurant. These rewards are examples.</Title>
          <Planner />
        </Band>

        <Band id="tables">
          <Title title="Orders from the table">Each table has a QR code. Customers who have joined order from their phone and pay at the counter. Staff update the order as the kitchen works through it.</Title>
          <Grid columns={{ minWidth: 280, max: 2 }} gap={6}>
            <div className={s.table}>
              <div className={s.stand}><TableCode /><Text type="large" weight="semibold">Table 4</Text></div>
            </div>
            <OrderTicket />
          </Grid>
        </Band>

        <Band id="outlets" muted>
          <Title title="One balance at every outlet">Points earned at one outlet can be spent at another. Other restaurants on Maître never see your customers.</Title>
          <Outlets />
        </Band>

        <Band id="marketing">
          <Title title="Marketing campaigns for your regulars">
            Send a one-time offer to a group of customers or set up a campaign that runs automatically.
            Members see offers in their portal and can opt in to SMS or WhatsApp.
          </Title>
          <Grid columns={{ minWidth: 280, max: 2 }} gap={6}>
            <MediaTheme mode="dark">
              <div className={s.offer}>
                <VStack gap={2}>
                  <Text color="secondary">Sample birthday offer</Text>
                  <Heading level={3}>Happy birthday, Aarav!</Heading>
                  <Text as="p">Enjoy a free dessert on your next visit to Corner Cup.</Text>
                </VStack>
                {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
                <img src="/landing/dessert.webp" width={480} height={480} alt="" loading="lazy" />
              </div>
            </MediaTheme>
            <VStack gap={5}>
              <VStack gap={1}>
                <Heading level={3}>Welcome new members</Heading>
                <Text as="p" color="secondary">Send a welcome offer when someone joins, then follow up after their first visit or when they come back.</Text>
              </VStack>
              <VStack gap={1}>
                <Heading level={3}>Bring regulars back</Heading>
                <Text as="p" color="secondary">Invite customers back after 30 days away, or celebrate a birthday or anniversary with a yearly offer.</Text>
              </VStack>
              <VStack gap={1}>
                <Heading level={3}>Reward referrals</Heading>
                <Text as="p" color="secondary">When a referred friend makes their first paid visit, both friends receive a voucher.</Text>
              </VStack>
            </VStack>
          </Grid>
        </Band>

        <Band id="steps" muted>
          <Title title="How it works" />
          <Grid columns={{ minWidth: 240, max: 3 }} gap={8}>
            {steps.map(([title, body]) => (
              <VStack key={title} gap={2}>
                <Heading level={3}>{title}</Heading>
                <Text as="p" color="secondary">{body}</Text>
              </VStack>
            ))}
          </Grid>
        </Band>

        <Band id="pricing">
          <Title title="Sample monthly prices">We are still setting prices. These are samples, and nothing is charged during the pilot. <Link type="inherit" hasUnderline href="/protected/owner/subscription">Manage your subscription</Link></Title>
          <Grid columns={{ minWidth: 280, max: 2 }} gap={6}>
            {LANDING_PLANS.map((plan) => (
              <Card key={plan.code} padding={6}>
                <VStack gap={5}>
                  <VStack gap={1}>
                    <Heading level={3}>{plan.name}</Heading>
                    <Text as="p" color="secondary">{plan.tagline}</Text>
                  </VStack>
                  <HStack gap={2} vAlign="end"><Text type="display-2" hasTabularNumbers>{formatPaise(plan.monthlyPaise)}</Text><Text color="secondary">per month</Text></HStack>
                  <List density="compact" edge="flush">
                    {plan.features.map((feature) => <ListItem key={feature} align="first-line" label={<Text>{feature}</Text>} startContent={<Icon icon="check" size="sm" />} />)}
                  </List>
                  <Button as="a" label={`Request ${plan.name}`} width="100%" href="#contact" data-topic={plan.name} />
                </VStack>
              </Card>
            ))}
          </Grid>
        </Band>

        <Band id="faq">
          <Title title="Common questions" />
          <CollapsibleGroup hasDividers density="spacious">
            {questions.map(([question, answer]) => (
              <Collapsible key={question} value={question} trigger={<Text type="large" weight="medium">{question}</Text>}>
                <VStack maxWidth={680}><Text as="p" color="secondary">{answer}</Text></VStack>
              </Collapsible>
            ))}
          </CollapsibleGroup>
        </Band>

        <Band id="contact" muted>
          <Title title="Contact us">Tell us about your restaurant, or ask for help with an account. Use made-up details for this test version.</Title>
          <Enquiry />
        </Band>
      </AppShell>
      <MediaTheme mode="dark">
        <footer className={s.foot}>
          <HStack gap={5} wrap="wrap" hAlign="center">
            <Link as="a" color="secondary" href="#contact" data-topic="Support">Contact support</Link>
            <Link color="secondary" href="/auth/login">Sign in</Link>
          </HStack>
          <p className={s.word} aria-hidden="true">
            Ma<span>ı<svg viewBox="0 0 60 42" fill="currentColor"><circle cx="30" cy="6" r="5.5" /><path d="M2 40a28 27 0 0 1 56 0Z" /></svg></span>tre
          </p>
        </footer>
      </MediaTheme>
    </>
  );
}
