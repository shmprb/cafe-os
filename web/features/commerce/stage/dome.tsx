"use client";
import { useEffect, useRef, useState } from "react";
import s from "../store.module.css";

/** The silver dome. A picture stands in until the live version is ready, and for good where it cannot run. */
export function Dome({ lift }: { lift: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<ReturnType<typeof import("./scene").stage> | null>(null);
  const goal = useRef(lift);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let gone = false;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const load = async () => {
      try {
        const { stage } = await import("./scene");
        if (gone || !canvas.current) return;
        live.current = stage(canvas.current, still);
        live.current.lift(goal.current);
        setReady(true);
      } catch {
        // No WebGL here: the pictures stay.
      }
    };
    const timer = setTimeout(load, 200);
    // The reflections follow the mouse, or the page as it scrolls on a phone.
    const mouse = (event: PointerEvent) => event.pointerType === "mouse" && live.current?.light(event.clientX / innerWidth);
    const scroll = () => matchMedia("(hover: none)").matches && live.current?.light(0.2 + Math.min(1, scrollY / innerHeight) * 0.8);
    addEventListener("pointermove", mouse, { passive: true });
    addEventListener("scroll", scroll, { passive: true });
    return () => {
      gone = true;
      clearTimeout(timer);
      removeEventListener("pointermove", mouse);
      removeEventListener("scroll", scroll);
      live.current?.end();
      live.current = null;
    };
  }, []);

  useEffect(() => {
    goal.current = lift;
    live.current?.lift(lift);
  }, [lift]);

  return (
    <div className={s.dome} data-live={ready} data-open={lift > 0.4} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
      <img src="/landing/dome-closed.webp" width={1200} height={900} alt="" fetchPriority="high" />
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
      <img src="/landing/dome-open.webp" width={1200} height={900} alt="" loading="lazy" />
      <canvas ref={canvas} />
    </div>
  );
}
