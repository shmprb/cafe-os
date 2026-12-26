import { useCallback, useState } from "react";

/**
 * Whether the block it is attached to has less than `minimum` pixels, whatever the window or the sidebar do.
 * Attach it to a wrapper that may shrink, so what is inside cannot stretch it.
 */
export function useNarrow(minimum: number) {
  const [narrow, setNarrow] = useState(false);
  const box = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const measure = () => { if (element.clientWidth) setNarrow(element.clientWidth < minimum); };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, [minimum]);
  return [box, narrow] as const;
}
