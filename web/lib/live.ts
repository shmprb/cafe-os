import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { meaningOf } from "./api";

export type LiveState<T> = {
  /** The last good answer. It stays while later checks fail. */
  data: T | undefined;
  /** Why the latest check failed, or null when it worked. */
  failure: unknown;
  /** When `data` was last confirmed, in milliseconds. */
  at: number | null;
};

const browser = {
  now: () => Date.now(),
  random: () => Math.random(),
  visible: () => typeof document === "undefined" || document.visibilityState !== "hidden",
  /** Calls back when it is worth checking again at once: the page is shown, or the connection returns. */
  wake(tell: () => void) {
    document.addEventListener("visibilitychange", tell);
    window.addEventListener("online", tell);
    return () => {
      document.removeEventListener("visibilitychange", tell);
      window.removeEventListener("online", tell);
    };
  },
};

/**
 * Keeps one server read fresh. Only one check runs at a time, the next is planned after the last one
 * ends, and an answer counts only if nothing newer was asked or changed while it was on its way.
 * It rests while the page is hidden, slows down while checks fail, and stops when access has ended.
 */
export function createLive<T>({ every, initial, at, env = browser }: { every: number; initial?: T; at?: number; env?: typeof browser }) {
  let state: LiveState<T> = { data: initial, failure: null, at: initial === undefined ? null : at ?? env.now() };
  let turn = 0;
  let failures = 0;
  let acting = 0;
  let read: (() => Promise<T>) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watchers = new Set<() => void>();

  function show(next: Partial<LiveState<T>>) {
    state = { ...state, ...next };
    watchers.forEach((tell) => tell());
  }
  function plan() {
    clearTimeout(timer);
    if (!read || acting || !env.visible() || ["signed_out", "two_step", "no_access"].includes(state.failure ? meaningOf(state.failure) : "")) return;
    const wait = failures ? Math.min(60000, every * 2 ** failures) * (0.75 + env.random() / 2) : every;
    timer = setTimeout(check, wait);
  }
  async function check() {
    clearTimeout(timer);
    if (!read || acting) return;
    const mine = ++turn;
    try {
      const data = await read();
      if (mine !== turn) return;
      failures = 0;
      show({ data, failure: null, at: env.now() });
    } catch (failure) {
      if (mine !== turn) return;
      failures += 1;
      show({ failure });
    }
    plan();
  }

  return {
    get: () => state,
    subscribe(tell: () => void) {
      watchers.add(tell);
      return () => { watchers.delete(tell); };
    },
    start(reader: () => Promise<T>) {
      read = reader;
      // A page can come back after a rest, with an answer from long ago.
      if (state.at === null || env.now() - state.at >= every) void check();
      else plan();
      const sleep = env.wake(() => {
        if (env.visible()) void check();
        else clearTimeout(timer);
      });
      return () => {
        read = null;
        turn += 1;
        clearTimeout(timer);
        sleep();
      };
    },
    /** Checks now, for a "Try again" button. */
    check,
    /** Puts a known newer value on screen, such as the record a change returned. */
    put(change: (data: T) => T) {
      turn += 1;
      if (state.data !== undefined) show({ data: change(state.data), failure: null, at: env.now() });
      plan();
    },
    /** Runs a change. Checks already on their way are ignored, and a fresh one follows. */
    async act<R>(change: () => Promise<R>): Promise<R> {
      acting += 1;
      turn += 1;
      clearTimeout(timer);
      try {
        return await change();
      } finally {
        acting -= 1;
        if (!acting) void check();
      }
    },
  };
}

/**
 * `key` says whose data this is, such as the outlet or the table, and is all that `read` may depend on.
 * A new key starts afresh, so an answer for one can never appear under another. Null keeps it switched off.
 */
export function useLive<T>(key: string | null, read: (key: string) => Promise<T>, { every, initial }: { every: number; initial?: T }) {
  const reader = useRef(read);
  useEffect(() => { reader.current = read; });
  const [first] = useState(() => ({ key, initial, at: initial === undefined ? undefined : Date.now() }));
  const live = useMemo(() => createLive<T>({ every, ...(key === first.key && { initial: first.initial, at: first.at }) }), [key, every, first]);
  useEffect(() => (key === null ? undefined : live.start(() => reader.current(key))), [key, live]);
  return { ...useSyncExternalStore(live.subscribe, live.get, live.get), check: live.check, put: live.put, act: live.act };
}

/** A random id. Browsers offer `crypto.randomUUID` only on https and localhost, and random bytes everywhere. */
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/**
 * One request id for one set of contents. Pressing again after a lost reply repeats the same request, and
 * any edit makes a new one. Call `done` once the server has answered yes.
 */
export function createRequestId(make: () => string = newId) {
  let last = { id: "", contents: "" };
  return {
    of(contents: unknown) {
      const text = JSON.stringify(contents);
      if (!last.id || last.contents !== text) last = { id: make(), contents: text };
      return last.id;
    },
    done() { last = { id: "", contents: "" }; },
  };
}
export function useRequestId() {
  const [request] = useState(() => createRequestId());
  return request;
}

/**
 * Adds one record, however often it is asked to. A try that got no clear answer is settled first, by sending that
 * very request again. What the person changed since then is saved to the record it made, never to a second one.
 */
export function createAdd(make: () => string = newId) {
  let open: { req: string; sent: unknown; id?: string; changed: boolean } | null = null;
  return {
    /** True while a try may have been saved without an answer. */
    get pending() { return open !== null; },
    /** Forgets that try, for when what it held is gone from the screen. */
    drop() { open = null; },
    async save<T extends object>(contents: T, add: (contents: T, req: string) => Promise<string>, change: (id: string, contents: T) => Promise<unknown>) {
      const first = open ??= { req: make(), sent: contents, changed: false };
      try {
        first.id ??= await add(first.sent as T, first.req);
      } catch (failure) {
        // Only a clear no means that nothing was saved. The end of a sign-in says nothing about an earlier try.
        if (meaningOf(failure) === "refused") open = null;
        throw failure;
      }
      // A change may also have been saved without an answer, so from the first one on, what is wanted now is always sent.
      first.changed ||= JSON.stringify(first.sent) !== JSON.stringify(contents);
      if (first.changed) await change(first.id, contents);
      open = null;
      return first.id;
    },
  };
}
