import { useEffect } from "react";

/** Puts keyboard focus on the heading of the page in view. Pages left behind stay in the document, hidden, so they are passed over. */
export function focusHeading() {
  const heading = [...document.querySelectorAll("h1")].find((element) => element.getClientRects().length > 0);
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

/** For when a button or dialog that held focus has gone: back to the heading instead of to nothing. */
export function keepFocus() {
  if (!document.activeElement || document.activeElement === document.body) focusHeading();
}
/** The same for a question that closes. `holder` names it while it is there. */
export function useKeepFocus(holder: string | undefined) {
  useEffect(() => (holder ? () => { requestAnimationFrame(keepFocus); } : undefined), [holder]);
}

let shown = "";
let moved = false;
/** Moves focus to the new page's heading when the customer changes page. The first page after a load leaves it where the browser put it. */
export function usePageFocus(page: string, ready: boolean) {
  useEffect(() => {
    moved = shown !== "" && shown !== page;
    shown = page;
    if (!moved) return;
    // A menu or question that is still open hands focus back when it closes, so wait for that.
    const open = document.querySelector("dialog[open]");
    if (!open) {
      focusHeading();
      return;
    }
    open.addEventListener("close", focusHeading, { once: true });
    return () => open.removeEventListener("close", focusHeading);
  }, [page]);
  // A heading shown while loading gives way to the real one.
  useEffect(() => { if (ready && moved) keepFocus(); }, [ready]);
}
