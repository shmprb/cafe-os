"use client";
import { useEffect, useRef, useState } from "react";
import { formatPoints } from "./logic";

/** Rolls a number to its new value. Jumps straight there when motion is reduced. A figure is never split over two lines. */
export function Rolling({ value, name, delay = 0 }: { value: number; name?: string; delay?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const began = performance.now() + (reduced ? 0 : delay);
    let frame = requestAnimationFrame(function tick(now) {
      const t = reduced ? 1 : Math.min(1, Math.max(0, now - began) / 900);
      const at = Math.round(start + (value - start) * (1 - (1 - t) ** 4));
      from.current = at;
      setShown(at);
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, delay]);
  return <span data-balance={name} style={{ whiteSpace: "nowrap" }}>{formatPoints(shown)}</span>;
}
