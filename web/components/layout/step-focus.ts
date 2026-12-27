import { useEffect, useRef } from "react";

/** Marks a block of work that can take the focus, such as the reward approval or the receipt form. */
export const step = { "data-step": "", tabIndex: -1 } as const;

/**
 * Keeps the keyboard's place when the control it was on goes away. Attach it to the part of a screen whose
 * blocks come and go. The last block on screen takes the focus, because that is where the work now is.
 */
export function useStepFocus() {
  const area = useRef<HTMLElement>(null);
  const held = useRef<Element | null>(null);

  useEffect(() => {
    const enter = ({ target }: FocusEvent) => {
      held.current = target instanceof Element && area.current?.contains(target) ? target : null;
    };
    // Leaving a control that is still there is the person's own choice. Browsers disagree on whether a removed one says so.
    const leave = ({ target }: FocusEvent) => window.setTimeout(() => {
      if (held.current === target && held.current?.isConnected && document.activeElement !== target) held.current = null;
    });
    document.addEventListener("focusin", enter);
    document.addEventListener("focusout", leave);
    return () => {
      document.removeEventListener("focusin", enter);
      document.removeEventListener("focusout", leave);
    };
  }, []);

  useEffect(() => {
    if (!held.current || held.current.isConnected) return;
    held.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const shown = [...(area.current?.querySelectorAll<HTMLElement>("[data-step]") ?? [])].filter((block) => block.getClientRects().length);
    shown.at(-1)?.focus();
  });

  return area;
}
