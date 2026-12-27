"use client";

import { useState, type RefObject } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxList, CheckboxListItem } from "@astryxdesign/core/CheckboxList";
import { Text } from "@astryxdesign/core/Text";
import { dateTime, money, pointsText } from "@/components/loyalty/format";
import { call, type BillOrder } from "@/lib/api";
import { useLive } from "@/lib/live";

const OTHER = "another";
const none: BillOrder[] = [];
const names = (orders: BillOrder[]) => new Intl.ListFormat("en-IN").format(orders.map((order) => order.number));

/**
 * A till prints its own number, so only the person holding the bill can say whether it is for an order that was, or will be,
 * marked as paid in Orders. This asks about one customer at one outlet, and keeps what was said.
 */
export function useBillOrders(c: string, o: string, customer: string | null) {
  const key = customer && `${o}/${customer}`;
  const live = useLive<BillOrder[]>(key, (asked) => call("cafe_bill_orders", { c, o: asked.split("/")[0], customer: asked.split("/")[1] }, 10000), { every: 15000 });
  // `other` holds the orders that were on screen when someone said it is another bill. One that comes later is asked about.
  const [said, say] = useState<{ key: string | null; ticked: string[]; other: string[] | null }>({ key: null, ticked: [], other: null });
  const list = live.data ?? none;
  const mine = said.key === key ? said : null;
  const ticked = list.filter((order) => mine?.ticked.includes(order.id));
  const isOther = !ticked.length && Boolean(list.length && mine?.other && list.every((order) => mine.other!.includes(order.id)));
  return {
    list, ticked, isOther, live,
    isAnswered: !list.length || ticked.length > 0 || isOther,
    /** The ticked orders whose points were added when they were marked as paid. Their bill must not be entered again. */
    counted: ticked.filter((order) => order.counted),
    choose(values: string[]) {
      const other = values.includes(OTHER) && !isOther;
      say({ key, ticked: other ? [] : values.filter((id) => id !== OTHER), other: other ? list.map((order) => order.id) : null });
    },
    /** What the server needs to know about these orders, when there are any. */
    params: () => list.length ? { orders: ticked.map((order) => order.id), apart: list.filter((order) => !ticked.includes(order)).map((order) => order.id) } : {},
  };
}
type Asked = ReturnType<typeof useBillOrders>;

export function BillOrders({ asked, name, problem, isDisabled, field }: { asked: Asked; name: string; problem?: string; isDisabled?: boolean; field?: RefObject<HTMLDivElement | null> }) {
  const { list, ticked, isOther, live, choose } = asked;
  if (!live.data && live.failure) return <Banner status="warning" title={`Could not check whether ${name} has an order here`} endContent={<Button size="sm" label="Check again" onClick={() => void live.check()} />} />;
  if (!list.length) return null;
  return (
    <div ref={field}>
      <CheckboxList
        label="Is this bill for an order?" isRequired hasDividers width="100%" isDisabled={isDisabled}
        description={`Tick every order on it, so ${name} gets the points once.`}
        value={isOther ? [OTHER] : ticked.map((order) => order.id)} onChange={choose}
        status={problem ? { type: "error", message: problem } : undefined}
      >
        {list.map((order) => <CheckboxListItem
          key={order.id} value={order.id} label={`${order.table ?? "Counter"}, ${order.number}`}
          description={<Text type="supporting" color="secondary">{dateTime(order.at)}. {order.counted ? `Already paid in Orders${order.earned ? `, ${pointsText(order.earned)} added` : ""}.` : "Not paid yet."}</Text>}
          endContent={<Text hasTabularNumbers textWrap="nowrap">{money(order.total)}</Text>}
        />)}
        <CheckboxListItem value={OTHER} label="No, this is another bill" />
      </CheckboxList>
    </div>
  );
}

/** What to do instead of entering a bill that holds an order whose points were already added. Nothing when it holds none. */
export function countedAdvice({ ticked, counted }: Asked) {
  if (!counted.length) return null;
  const open = ticked.filter((order) => !order.counted);
  const earned = counted.reduce((sum, order) => sum + order.earned, 0);
  return {
    title: "This bill is already counted",
    text: `${names(counted)} ${counted.length === 1 ? "was" : "were"} marked as paid in Orders${earned ? `, and ${pointsText(earned)} ${earned === 1 ? "was" : "were"} added` : ""}. ${open.length
      ? `Mark ${names(open)} as paid there too, instead of entering the bill here.`
      : "There is nothing more to enter."}`,
    /** Orders on the same bill that still wait to be paid. */
    isOpen: open.length > 0,
  };
}
