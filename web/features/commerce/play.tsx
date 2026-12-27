"use client";
import { useState, type CSSProperties } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Slider } from "@astryxdesign/core/Slider";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Heading, Text } from "@astryxdesign/core/Text";
import { MediaTheme } from "@astryxdesign/core/theme";
import { previewPoints } from "../checkout/logic";
import { formatPaise, formatPoints } from "./logic";
import { Rolling } from "./rolling";
import s from "./store.module.css";

const rewards = [
  { name: "Coffee", cost: 250, art: "coffee" },
  { name: "Dessert", cost: 500, art: "dessert" },
  { name: "Main course", cost: 1000, art: "main-course" },
  { name: "Dinner for two", cost: 2000, art: "dinner-for-two" },
];

export function Planner() {
  const [bill, setBill] = useState(300);
  const [rate, setRate] = useState(10);
  const [visits, setVisits] = useState(17);
  const total = previewPoints(bill * 100, rate) * visits;
  const best = rewards.filter((reward) => reward.cost <= total).at(-1);
  return (
    <div className={s.planner}>
      <Card padding={6}>
        <VStack gap={6}>
          <Slider label="Usual bill" valueDisplay="text" min={100} max={1000} step={50} value={bill} onChange={setBill} formatValue={(value) => formatPaise(value * 100)} />
          <Slider label="Points per ₹100" valueDisplay="text" min={5} max={25} step={5} value={rate} onChange={setRate} />
          <Slider label="Visits" valueDisplay="text" min={1} max={40} step={1} value={visits} onChange={setVisits} />
          <Heading level={3}>{formatPoints(total)} points, {best ? `enough for a free ${best.name.toLowerCase()}` : `${formatPoints(rewards[0].cost - total)} short of the first reward`}</Heading>
        </VStack>
      </Card>
      <MediaTheme mode="dark">
        <ul className={s.shelf}>
          {rewards.map(({ name, cost, art }) => (
            <li key={name} data-reached={cost <= total} style={{ "--near": Math.min(1, total / cost) } as CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
              <img src={`/landing/${art}.webp`} width={480} height={480} alt="" loading="lazy" />
              <ProgressBar label={name} value={Math.min(total, cost)} max={cost} variant={cost <= total ? "success" : "accent"} hasValueLabel formatValueLabel={() => formatPoints(cost)} />
            </li>
          ))}
        </ul>
      </MediaTheme>
    </div>
  );
}

const stops = ["Received", "Preparing", "Ready", "Served"];
export function OrderTicket() {
  const [stop, setStop] = useState(1);
  return (
    <Card padding={6}>
      <VStack gap={4}>
        <HStack hAlign="between" vAlign="center"><Heading level={3}>Table 4</Heading><Badge label="Sample order" /></HStack>
        <List density="compact" edge="flush" hasDividers>
          <ListItem label="Grilled fish" endContent={<Text>2</Text>} />
          <ListItem label="Lemon tart" endContent={<Text>1</Text>} />
        </List>
        <Stepper orientation="vertical" activeStep={stop} density="compact" label="Order progress">
          {stops.map((name, i) => <Step key={name} step={i} label={name} />)}
        </Stepper>
        <Button
          label={stop === stops.length - 1 ? "Start a new order" : `Mark as ${stops[stop + 1].toLowerCase()}`}
          variant="primary" width="100%" onClick={() => setStop((stop + 1) % stops.length)}
        />
      </VStack>
    </Card>
  );
}

const outlets = ["Market Road", "Riverside"];
const claim = 500;
export function Outlets() {
  const [left, setLeft] = useState(1200);
  const [last, setLast] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const empty = left < claim;

  function serve(name: string) {
    setLeft(empty ? 1200 : left - claim);
    setLast(empty ? null : name);
    setRun(run + 1);
  }

  return (
    <VStack gap={4}>
      <div className={s.pair}><div className={s.outlets}>
        {last && <span key={run} className={s.courier} data-from={outlets.indexOf(last)} aria-hidden="true">−{claim}</span>}
        {outlets.map((name) => (
          <Card key={name} padding={6}>
            <VStack gap={4}>
              <VStack gap={1}>
                <Heading level={3}>{name}</Heading>
                <Text type="display-2" hasTabularNumbers><Rolling value={left} delay={last && last !== name ? 700 : 0} /></Text>
                <Text color="secondary">points for Aarav</Text>
              </VStack>
              <Button label={empty ? `Start over at ${name}` : `Spend ${claim} points at ${name}`} onClick={() => serve(name)}>{empty ? "Start over" : `Spend ${claim}`}</Button>
            </VStack>
          </Card>
        ))}
      </div></div>
      <Text as="p" role="status">
        {last
          ? `Aarav spent ${claim} at ${last}. ${outlets.find((name) => name !== last)} shows ${formatPoints(left)} too.`
          : "Spend 500 of Aarav’s points at either outlet."}
      </Text>
    </VStack>
  );
}
