"use client";

import { useEffect, useRef, type FocusEvent } from "react";
import { Text } from "@astryxdesign/core/Text";
import { meaningOf } from "@/lib/api";
import { clock } from "./order";

const isShown = (element: HTMLElement) => element.getClientRects().length > 0;

/**
 * Keyboard focus must not fall to nothing when the control that has it goes away. Put the returned handler
 * on the whole screen. When the focused control has gone and nothing else took focus, focus follows the
 * order it belonged to, and otherwise goes to the nearest block that is still there: to its `data-next`
 * control, or to the block itself when it can take focus.
 */
export function useHeldFocus() {
  const path = useRef<HTMLElement[]>([]);
  useEffect(() => {
    let frame = 0;
    function land() {
      const [held, ...around] = path.current;
      if (!held || isShown(held) || (document.activeElement && document.activeElement !== document.body)) return;
      const order = around.find((block) => block.dataset.order)?.dataset.order;
      const moved = order ? [...document.querySelectorAll<HTMLElement>("[data-order]")].filter((block) => block.dataset.order === order) : [];
      for (const block of [...moved, ...around].filter(isShown)) {
        const next = [...block.querySelectorAll<HTMLElement>("[data-next]")].find(isShown) ?? (block.hasAttribute("tabindex") ? block : null);
        if (next) return next.focus({ preventScroll: true });
      }
    }
    // The page is watched, not one component: whatever takes the control away, a dialog that closes included, is seen.
    const watch = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(land); });
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    return () => { watch.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  return (event: FocusEvent<HTMLElement>) => {
    // A dialog gives focus back by itself, so remember the place it was opened from.
    if (!event.currentTarget.contains(event.target) || event.target.closest("dialog")) return;
    path.current = [];
    for (let element: HTMLElement | null = event.target; element && element !== event.currentTarget.parentElement; element = element.parentElement) path.current.push(element);
  };
}

/** One quiet line while the latest checks fail. What was last loaded stays on screen. */
export function Freshness({ live, ended }: { live: { failure: unknown; at: number | null }; ended: string }) {
  const meaning = live.failure ? meaningOf(live.failure) : null;
  const text = meaning === "no_access" ? ended
    : (meaning === "unknown" || meaning === "refused") && live.at !== null ? `Not updated since ${clock(live.at)}. Trying again.` : "";
  return <Text as="p" role="status" color="secondary">{text}</Text>;
}
