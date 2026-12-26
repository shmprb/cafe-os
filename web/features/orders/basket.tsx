"use client";

import { useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { meaningOf, type MenuItem } from "@/lib/api";
import { useRequestId } from "@/lib/live";
import { limit } from "@/lib/validation/typed";
import { money } from "@/components/loyalty/format";
import { itemCount, type Order } from "./order";
import s from "./basket.module.css";

export const MOST_DISHES = 30;
const MOST_OF_ONE = 20;

export type Basket = { quantities: Record<string, number>; note: string };
export type Contents = { items: { id: string; quantity: number }[]; note: string | null };

const isFull = (basket: Basket) => Object.keys(basket.quantities).length >= MOST_DISHES;
export function withDish(basket: Basket, id: string, change: number): Basket {
  if (!basket.quantities[id] && isFull(basket)) return basket;
  const quantity = Math.max(0, Math.min(MOST_OF_ONE, (basket.quantities[id] ?? 0) + change));
  const quantities = { ...basket.quantities, [id]: quantity };
  if (!quantity) delete quantities[id];
  return { ...basket, quantities };
}

/** What is left once an order is in. A dish or a note added while it was on its way stays. */
export function withoutSent(basket: Basket, sent: Contents): Basket {
  const left = sent.items.reduce((rest, { id, quantity }) => withDish(rest, id, -quantity), basket);
  return { ...left, note: (basket.note.trim() || null) === sent.note ? "" : basket.note };
}

/** The order being put together, for a guest at a table and for staff alike. */
export function useBasket(menu: MenuItem[]) {
  const [basket, setBasket] = useState<Basket>({ quantities: {}, note: "" });
  const [touched, setTouched] = useState("");
  const [isUnsure, setUnsure] = useState(false);
  const latest = useRef(basket);
  const request = useRequestId();
  function update(change: (basket: Basket) => Basket) {
    latest.current = change(latest.current);
    setBasket(latest.current);
  }
  // Only what is listed: a dish taken off the menu since it was added cannot be ordered.
  const lines = menu.filter(({ id }) => basket.quantities[id]).map(({ id, name, price }) => {
    const quantity = basket.quantities[id];
    return { id, name, quantity, total: price * quantity };
  });
  const pieces = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = lines.reduce((sum, line) => sum + line.total, 0);
  const dish = menu.find(({ id }) => id === touched);

  return {
    lines, pieces, total, note: basket.note,
    isFull: isFull(basket),
    /**
     * An order went out and no answer came back. Until it is settled by sending the very same one again, nothing in it
     * may change: a changed order would be a new one, and the first may already be in the kitchen.
     */
    isUnsure,
    /** The last change in words, for one status region that is always on the page. */
    news: dish ? `${dish.name}: ${basket.quantities[dish.id] ?? 0}. ${itemCount(pieces)}, ${money(total)}.` : "",
    quantity: (id: string) => basket.quantities[id] ?? 0,
    change(id: string, by: number) { update((now) => withDish(now, id, by)); setTouched(id); },
    setNote(note: string) { update((now) => ({ ...now, note: limit(note, 240) })); },
    /**
     * Sends what is in the basket now and, once the server says yes, takes away only that. `to` is all else
     * that makes this order the one it is, so sending the same order again repeats the same request.
     */
    async send(to: Record<string, unknown>, place: (contents: Contents, req: string) => Promise<Order>) {
      const contents: Contents = { items: lines.map(({ id, quantity }) => ({ id, quantity })), note: basket.note.trim() || null };
      const order = await place(contents, request.of({ ...to, ...contents })).catch((failure: unknown) => {
        setUnsure(meaningOf(failure) === "unknown");
        throw failure;
      });
      setUnsure(false);
      request.done();
      update((now) => withoutSent(now, contents));
      setTouched("");
      const { quantities, note } = latest.current;
      return { order, isEmpty: !note.trim() && !menu.some(({ id }) => quantities[id]) };
    },
  };
}

/** Everything an order is made of. It rests while an order that went out has not been answered. */
export function Held({ while: held, children }: { while: boolean; children: React.ReactNode }) {
  return <fieldset disabled={held} className={s.held}>{children}</fieldset>;
}

/** Minus, count and plus for one dish. At zero the minus goes and focus moves to the plus (`useHeldFocus`). */
export function Quantity({ name, quantity, isFull, isDisabled = false, addRef, onChange }: {
  name: string; quantity: number; isFull: boolean; isDisabled?: boolean; addRef?: React.Ref<HTMLButtonElement>; onChange: (by: number) => void;
}) {
  return (
    <HStack gap={2} vAlign="center">
      {quantity > 0 && <>
        <IconButton size="lg" variant="secondary" label={`Remove ${name}`} icon={<Icon icon={Minus} color="inherit" />} onClick={() => onChange(-1)} />
        <Text weight="semibold" hasTabularNumbers>{quantity}<VisuallyHidden> in the order</VisuallyHidden></Text>
      </>}
      <IconButton
        ref={addRef} data-next="" size="lg" variant="secondary" label={`Add ${name}`} icon={<Icon icon={Plus} color="inherit" />}
        isDisabled={isDisabled || quantity >= MOST_OF_ONE || (isFull && !quantity)} onClick={() => onChange(1)}
      />
    </HStack>
  );
}
