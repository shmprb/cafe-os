"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import s from "../store.module.css";

type Connection = EventTarget & { saveData?: boolean; effectiveType?: string };
const connection = () => (navigator as Navigator & { connection?: Connection }).connection;
const less = ["(prefers-reduced-motion: reduce)", "(prefers-reduced-data: reduce)"];

/** The live version is a large download that moves. It is for people who asked for neither less data nor less motion, on a fast connection. */
function welcome() {
  const link = connection();
  return !less.some((query) => matchMedia(query).matches) && !link?.saveData && !/2g|3g/.test(link?.effectiveType ?? "");
}
function watch(tell: () => void) {
  const sources = [...less.map((query) => matchMedia(query)), connection()];
  sources.forEach((source) => source?.addEventListener?.("change", tell));
  return () => sources.forEach((source) => source?.removeEventListener?.("change", tell));
}

/** Calls back once, when the box is on screen, the page has loaded and the browser has nothing else to do. */
function whenIdle(box: Element, start: () => void) {
  let seen = false;
  let idle: number | undefined;
  const rest = "requestIdleCallback" in window ? requestIdleCallback : (run: () => void) => window.setTimeout(run, 1500);
  const stop = "cancelIdleCallback" in window ? cancelIdleCallback : clearTimeout;
  const look = () => {
    if (idle !== undefined) stop(idle);
    idle = seen && document.readyState === "complete" ? rest(() => { end(); start(); }) : undefined;
  };
  const sight = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; look(); });
  sight.observe(box);
  addEventListener("load", look);
  function end() {
    if (idle !== undefined) stop(idle);
    sight.disconnect();
    removeEventListener("load", look);
  }
  return end;
}

/** The silver dome. Two pictures show it closed and open; the live version takes over where it is welcome and can run. */
export function Dome({ lift }: { lift: number }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<ReturnType<typeof import("./scene").stage> | null>(null);
  const goal = useRef(lift);
  const wanted = useSyncExternalStore(watch, welcome, () => false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!wanted || !box.current) return;
    let gone = false;
    // The reflections follow the mouse, or the page as it scrolls on a phone.
    const phone = matchMedia("(hover: none)").matches;
    const moves = phone ? "scroll" : "pointermove";
    const follow = (event: Event) => live.current?.light(phone ? 0.2 + Math.min(1, scrollY / innerHeight) * 0.8 : (event as PointerEvent).clientX / innerWidth);
    const end = () => {
      removeEventListener(moves, follow);
      live.current?.end();
      live.current = null;
      setReady(false);
    };
    const wait = whenIdle(box.current, async () => {
      try {
        const { stage } = await import("./scene");
        if (gone || !canvas.current) return;
        live.current = stage(canvas.current);
        live.current.lift(goal.current);
        // A phone can take its graphics memory back. The pictures then return.
        canvas.current.addEventListener("webglcontextlost", end, { once: true });
        addEventListener(moves, follow, { passive: true });
        setReady(true);
      } catch {
        // No WebGL here, or the download failed: the pictures stay.
      }
    });
    return () => {
      gone = true;
      wait();
      end();
    };
  }, [wanted]);

  useEffect(() => {
    goal.current = lift;
    live.current?.lift(lift);
  }, [lift]);

  return (
    <div ref={box} className={s.dome} data-live={ready} data-open={lift > 0.4} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
      <img src="/landing/dome-closed.webp" width={1200} height={900} alt="" fetchPriority="high" />
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
      <img src="/landing/dome-open.webp" width={1200} height={900} alt="" loading="lazy" />
      {wanted && <canvas ref={canvas} />}
    </div>
  );
}
