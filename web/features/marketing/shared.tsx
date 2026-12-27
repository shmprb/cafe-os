"use client";
import { useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { MediaTheme } from "@astryxdesign/core/theme";
import { Rolling } from "@/features/commerce/rolling";
import s from "@/features/portal/portal.module.css";
export type Brand = {
  title: string;
  colour: string;
  logo: string;
  review: string;
  reward: string;
  sms_header: string;
  wa_header: string;
};
export type Look = Pick<Brand, "title" | "colour" | "logo">;
/** The colour is stored as a plain hex value, so this repeats the theme's accent. */
const plain: Look = { title: "Loyalty card", colour: "#1b1b1b", logo: "" };
/** A card nobody has set up yet still holds the values the database starts with. Show the plain card until the owner saves one. */
export function cardLook(brand?: Look | null): Look {
  if (!brand) return plain;
  const untouched =
    !brand.logo &&
    brand.title === "Coffee club" &&
    brand.colour.toLowerCase() === "#126459";
  return untouched ? plain : brand;
}
/** White or near-black, whichever reads better. The worse case over any colour is 4.5 to 1. */
export function readableOn(colour: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(colour.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) >= 4.5 ? "#ffffff" : "#060403";
}
const figure = (value: number) => value.toLocaleString("en-IN");
/** Points that roll to a new value. A reversed sale can leave a balance below zero, which is shown as it is. */
export const Points = ({ value }: { value: number }) => value < 0 ? figure(value) : <Rolling value={value} />;
export type Goal = { cost: number; item: string };
export function LoyaltyCard({
  brand,
  name,
  points,
  member,
  goal,
  passed = [],
  status,
  level = 2,
}: {
  brand: Look;
  name: string;
  points: number;
  member: string;
  /** The next reward the points do not cover yet. */
  goal?: Goal;
  /** Costs of the rewards already covered, marked along the bar. */
  passed?: number[];
  /** What to say when there is no next reward. */
  status?: string;
  /** Heading level of the restaurant's name. */
  level?: 1 | 2 | 3;
}) {
  const own = brand.colour.toLowerCase() !== plain.colour;
  return (
    <MediaTheme mode="dark">
    <Card padding={0} maxWidth={480} role="region" aria-label="Loyalty card">
      {/* One light falls from the top of the card. A colour the owner chose lies over it as a head of its own. */}
      <VStack className={s.stage}>
      <VStack
        padding={4}
        className={own ? s.head : undefined}
        style={own ? { backgroundColor: brand.colour, color: readableOn(brand.colour) } : undefined}
      >
        <HStack gap={3} vAlign="center">
          {/* Logos may be see-through, so they sit on white. */}
          {brand.logo && <Avatar alt="" src={brand.logo} shape="rounded" size={48} tooltip={false} style={{ backgroundColor: "var(--color-on-dark)" }} />}
          <StackItem size="fill">
            <VStack gap={0.5}>
              <Heading level={level} type="display-3" color="inherit">{name}</Heading>
              <Text color="inherit">{brand.title}</Text>
            </VStack>
          </StackItem>
        </HStack>
      </VStack>
      <VStack padding={4} gap={6}>
        <VStack gap={0.5}>
          <Text type="display-1"><Points value={points} /></Text>
          <Text>{points === 1 ? "point" : "points"} to use now</Text>
        </VStack>
        <VStack gap={3}>
        {goal ? (
          <ProgressBar
            label={figure(goal.cost - points) + " more for " + goal.item}
            value={points}
            max={goal.cost}
            hasValueLabel
            formatValueLabel={(value, max) => figure(value) + " of " + figure(max)}
            marks={passed.map((cost) => ({ value: cost, label: "Reward at " + figure(cost) + " points" }))}
          />
        ) : (
          status && <Text weight="semibold">{status}</Text>
        )}
        <Text color="secondary">{member}</Text>
        </VStack>
      </VStack>
      </VStack>
    </Card>
    </MediaTheme>
  );
}
/** A paper ticket. The stub hangs below a perforated edge, and comes away once the voucher is used. */
export function Ticket({ children, stub, isTorn = false, ...rest }: { children: ReactNode; stub?: ReactNode; isTorn?: boolean; role?: "article" | "status"; "aria-label"?: string }) {
  return (
    <VStack maxWidth={480} width="100%" {...rest}>
      <VStack padding={4} gap={1} className={stub ? `${s.paper} ${s.above}` : s.paper}>{children}</VStack>
      {stub && <VStack padding={4} gap={1} className={isTorn ? `${s.paper} ${s.stub} ${s.torn}` : `${s.paper} ${s.stub}`}>{stub}</VStack>}
    </VStack>
  );
}
/** A message in the customer's account, with a code when it carries a reward. */
export function Voucher({
  title,
  body,
  gift,
  code,
}: {
  title: string;
  body: string | null;
  gift: string;
  code: string | null;
}) {
  return (
    <Ticket
      role="article"
      aria-label={title}
      stub={code && (
        <>
          <Text weight="semibold">{gift}</Text>
          <Text type="code" size="2xl" weight="semibold" data-voucher-code>{code}</Text>
          <Text color="secondary">Works once. Show this code at the counter.</Text>
        </>
      )}
    >
      <Heading level={3}>{title}</Heading>
      {body && <Text as="p">{body}</Text>}
    </Ticket>
  );
}
export function Share({ url }: { url: string }) {
  const [message, set] = useState("");
  const copied = message === "Copied";
  return (
    <VStack gap={2}>
      <TextInput
        label="Share link"
        isLabelHidden
        isReadOnly
        width="100%"
        value={url}
        onFocus={(e) => (e.target as HTMLInputElement).select()}
      />
      <HStack>
        <Button
          label={message || "Copy link"}
          icon={<Icon icon={copied ? Check : Copy} color="inherit" />}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              set("Copied");
            } catch {
              set("Select the link and copy it");
            }
          }}
        />
      </HStack>
    </VStack>
  );
}
type Found<K extends string> = Partial<Record<K, string>>;
/** Problems found on submit, shown on their fields. The first wrong field takes focus. */
export function useProblems<K extends string>() {
  const [found, set] = useState<Found<K>>({});
  const inputs = useRef(new Map<K, HTMLElement>());
  return {
    clear: () => set({}),
    keep: (key: K) => (element: HTMLElement | null) => {
      if (element) inputs.current.set(key, element);
      else inputs.current.delete(key);
    },
    status: (key: K) =>
      found[key] ? { type: "error" as const, message: found[key] } : undefined,
    /** True when there is nothing to fix. Keys are in the order of the fields. */
    passes(next: Found<K>) {
      set(next);
      const first = (Object.keys(next) as K[])[0];
      if (first) inputs.current.get(first)?.focus();
      return !first;
    },
  };
}
