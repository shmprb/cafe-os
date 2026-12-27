"use client";
import { useEffect, useReducer, useRef, type KeyboardEvent } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Kbd } from "@astryxdesign/core/Kbd";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Heading, Text } from "@astryxdesign/core/Text";
import { MediaTheme } from "@astryxdesign/core/theme";
import { Rolling } from "./rolling";
import { Dome } from "./stage/dome";
import s from "./store.module.css";
import { DEMO_CHECKOUT, demoTransition, formatPaise, formatPoints, initialDemoState, type DemoAction, type DemoStage, type DemoState } from "./logic";

const say: Record<DemoStage, string> = {
  ready: "Aarav has enough points for a free coffee.",
  requested: "Waiting for customer approval on Aarav’s phone.",
  approved: "Approved. Take payment, then save the receipt number.",
  settled: "Reward given. 30 points are pending until tomorrow.",
  declined: "Aarav declined. The points are unchanged.",
};
const counter: Partial<Record<DemoStage, { label: string; next: DemoAction }>> = {
  ready: { label: "Request Premium coffee", next: "request" },
  approved: { label: "Save POS receipt", next: "settle" },
  settled: { label: "Start again", next: "reset" },
  declined: { label: "Start again", next: "reset" },
};
const phone: Record<DemoStage, string> = {
  ready: "Nothing to approve.",
  requested: `Use 1,000 points for a ${DEMO_CHECKOUT.rewardName}?`,
  approved: "You approved this reward. 1,000 points are held.",
  settled: "Enjoy your coffee. 1,000 points used.",
  declined: "You declined this reward. No points were used.",
};
const progress: Record<DemoStage, number> = { ready: 0, requested: 1, approved: 2, settled: 3, declined: 0 };

const keys: Record<string, DemoAction> = { 1: "request", 2: "approve", 3: "settle" };

// How far the dome is lifted at each step.
const lifted: Record<DemoStage, number> = { ready: 0, requested: 0.05, approved: 0.2, settled: 1, declined: 0 };

function step(sale: DemoState, action: DemoAction) {
  return demoTransition(action === "request" && sale.stage === "settled" ? initialDemoState() : sale, action);
}

export function Demo() {
  const [sale, act] = useReducer(step, null, initialDemoState);
  const next = useRef<HTMLButtonElement>(null);
  const used = useRef(false);
  const main = counter[sale.stage];
  const asking = sale.stage === "requested";

  function press(action: DemoAction) {
    used.current = true;
    act(action);
  }

  // The next button is sometimes on the other card, so focus goes with every step.
  useEffect(() => {
    if (used.current) next.current?.focus();
    used.current = false;
  }, [sale.stage]);

  // 1, 2 and 3 run the sale only while the keyboard is in the sample. A click anywhere in it brings the keyboard there.
  function key(event: KeyboardEvent) {
    const action = keys[event.key];
    if (!action || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    press(action);
  }

  return (
    <div id="demo" className={s.set} data-stage={sale.stage} role="region" aria-label="Interactive checkout demo" tabIndex={-1} onKeyDown={key}>
      <Dome lift={lifted[sale.stage]} />
      <span className={s.call} aria-hidden="true" />
      <div className={s.counter}>
        <Card padding={5}>
          <VStack gap={4}>
            <HStack hAlign="between" vAlign="center" gap={2}>
              <Heading level={2}>At the counter</Heading>
              <Badge label="Sample sale" />
            </HStack>
            <Stepper activeStep={progress[sale.stage]} label="Sale progress" density="compact">
              <Step step={0} label="Ask" />
              <Step step={1} label="Approve" />
              <Step step={2} label="Save" />
            </Stepper>
            <VStack gap={1}>
              <HStack hAlign="between"><Text color="secondary">Paid items</Text><Text hasTabularNumbers>{formatPaise(DEMO_CHECKOUT.amountPaise)}</Text></HStack>
              <HStack hAlign="between"><Text color="secondary">{DEMO_CHECKOUT.rewardName}</Text><Text hasTabularNumbers>{formatPoints(DEMO_CHECKOUT.rewardCost)} points</Text></HStack>
            </VStack>
            <Text as="p" role="status">{say[sale.stage]}</Text>
            {main
              ? <Button ref={next} label={main.label} variant="primary" size="lg" width="100%" onClick={() => press(main.next)} />
              : <Button label="Waiting for Aarav" size="lg" width="100%" isDisabled />}
          </VStack>
        </Card>
      </div>
      <div className={s.side}>
      <div className={s.phone}>
        <Card padding={5}>
          <VStack gap={4}>
            <VStack gap={1}>
              <Heading level={2}>On Aarav’s phone</Heading>
              <Text color="secondary">Corner Cup</Text>
            </VStack>
            <Text as="p" type="large" weight={asking ? "semibold" : "normal"} color={asking ? "primary" : "secondary"}>{phone[sale.stage]}</Text>
            {asking && <VStack gap={2}>
              <Button ref={next} label="Approve as customer" variant="primary" size="lg" width="100%" onClick={() => press("approve")} />
              <Button label="Decline reward" size="lg" width="100%" onClick={() => press("decline")} />
            </VStack>}
          </VStack>
        </Card>
      </div>
      <VStack className={s.balance} gap={2} hAlign="center">
        <Text color="secondary">Aarav’s points</Text>
        <Text type="display-1" hasTabularNumbers><Rolling name="available" value={sale.available} /></Text>
        <HStack gap={4}>
          <Text color="secondary" hasTabularNumbers>Held <Rolling name="held" value={sale.held} /></Text>
          <Text color="secondary" hasTabularNumbers>Pending <Rolling name="pending" value={sale.pending} /></Text>
        </HStack>
        <HStack className={s.hint} vAlign="center" gap={2}>
          <Text color="secondary">Select the sample, then press</Text><Kbd keys="1" /><Kbd keys="2" /><Kbd keys="3" />
        </HStack>
      </VStack>
      </div>
    </div>
  );
}

/** Everything on the dark stage uses the design system's own dark side. */
export function Stage({ children }: { children: React.ReactNode }) {
  return <MediaTheme mode="dark"><section className={s.stage}>{children}</section></MediaTheme>;
}
