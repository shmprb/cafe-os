"use client";

import { useEffect, useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, Layout, LayoutContent, LayoutFooter, VStack } from "@astryxdesign/core/Layout";
import { useToast } from "@astryxdesign/core/Toast";
import { useHydrated } from "@/components/auth/use-hydrated";
import { meaningOf } from "@/lib/api";
import { createAdd } from "@/lib/live";
import moments from "./moments.module.css";

const UNSURE = "No reply came back, so this may already be saved.";
const LOOK = `${UNSURE} Check the list before you try again.`;
/** True of every form here: a new record keeps one request id, and saving the same values twice changes nothing. */
const AGAIN = `${UNSURE} Save it again to be sure. That will not make a second one.`;

/** Waits for the server to answer again. A refresh without a connection reloads the whole page and loses what was typed. */
async function reachable() {
  for (const pause of [0, 2000, 5000, 15000]) {
    await new Promise((done) => setTimeout(done, pause));
    if (await fetch("/icon.svg", { method: "HEAD", cache: "no-store" }).then(() => true, () => false)) return true;
  }
  return false;
}

/**
 * Runs one change at a time and keeps it busy until the refreshed records are on screen. When the reply is
 * lost, nothing closes and the records are read again, so a change that did get through can be seen.
 */
export function useSave() {
  const router = useRouter();
  const hydrated = useHydrated();
  const showToast = useToast();
  const [saving, setSaving] = useState(false);
  const [refreshing, start] = useTransition();
  const [key, setKey] = useState("");
  const [done, setDone] = useState<{ text: string }>();
  const [settled, setSettled] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (done) showToast({ body: done.text, uniqueID: "saved" });
  }, [done, showToast]);

  async function change(name: string, work: () => Promise<unknown>, text: string, after: (() => void) | undefined, unsure: string, failed: (reason: string) => void) {
    if (saving || refreshing) return false;
    setKey(name);
    setSaving(true);
    setSettled("");
    setError("");
    try {
      const id = await work();
      start(() => {
        router.refresh();
        setDone({ text });
        if (typeof id === "string") setSettled(id);
        after?.();
      });
      return true;
    } catch (failure) {
      const meaning = meaningOf(failure);
      if (meaning === "unknown") {
        failed(unsure);
        void reachable().then((yes) => { if (yes) start(() => router.refresh()); });
      } else if (failure instanceof Error && meaning !== "signed_out" && meaning !== "two_step") {
        failed(failure.message);
        // What was refused often clashes with a record that is not on this screen yet.
        if (meaning === "refused") start(() => router.refresh());
      }
      return false;
    } finally {
      setSaving(false);
    }
  }

  return {
    /** A change made straight from the page. A failure is shown over it, wherever the list is scrolled to. */
    run: (name: string, work: () => Promise<unknown>, text: string, after?: () => void) =>
      change(name, work, text, after, LOOK, (reason) => showToast({ type: "error", body: reason, uniqueID: "failed" })),
    /** A change made from a form. A failure stays with the form, in `error`. */
    save: (work: () => Promise<unknown>, text: string, after?: () => void) => change("save", work, text, after, AGAIN, setError),
    busy: saving || refreshing ? key : "",
    /** True until the page can respond, and while a change is being saved. */
    locked: !hydrated || saving || refreshing,
    /** Marks the row of the record that was just changed, once its new values are on screen. Work must return its ID. */
    isSettled: (id: string) => settled === id,
    rowClass: (id: string) => settled === id ? moments.settled : undefined,
    error,
    setError,
  };
}

/** Which record the form is open for. The record stays while the form closes, so its content does not vanish. */
export function useEditor<T>() {
  const [state, setState] = useState<{ record: T | null; isOpen: boolean; key: number }>({ record: null, isOpen: false, key: 0 });
  const [add] = useState(() => createAdd());
  return {
    ...state,
    /** Saves a new record. See `createAdd`. */
    add,
    open(record: T | null) {
      if (record) add.drop();
      // A new record that may already be saved opens again as it was left, so nobody types it a second time.
      const resume = add.pending;
      setState((current) => resume ? { ...current, isOpen: true } : { record, isOpen: true, key: current.key + 1 });
    },
    close: () => setState((current) => ({ ...current, isOpen: false })),
  };
}

type Checks<T> = { [K in keyof T]?: (value: T[K], values: T) => string | undefined };

/** Shows the found problems on their fields and moves to the first one. True when there are none. */
export function report<P extends object>(form: HTMLFormElement, found: P, show: (found: P) => void) {
  flushSync(() => show(found));
  if (!Object.values(found).some(Boolean)) return true;
  form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  return false;
}

export const problem = (message?: string) => message ? { type: "error" as const, message } : undefined;

/** Values and limits of one form. A number field holds null when it is empty or what was typed is not a number. */
export function useForm<T extends Record<string, unknown>>(initial: T, checks: Checks<T>) {
  const [values, setValues] = useState(initial);
  const [problems, setProblems] = useState<Partial<Record<keyof T, string>>>({});

  function set<K extends keyof T>(name: K, value: T[K]) {
    setValues((current) => ({ ...current, [name]: value }));
    setProblems((current) => current[name] ? { ...current, [name]: undefined } : current);
  }

  return {
    values,
    set,
    status: (name: keyof T) => problem(problems[name]),
    check(form: HTMLFormElement) {
      const found: Partial<Record<keyof T, string>> = {};
      for (const name of Object.keys(checks) as (keyof T)[]) {
        const wrong = checks[name]?.(values[name], values);
        if (wrong) found[name] = wrong;
      }
      return report(form, found, setProblems);
    },
  };
}

export { isEmail } from "@/lib/validation/typed";

/** Problem with a rupee amount between two limits given in rupees, or nothing. */
export function rupeeProblem(value: number | null, name: string, min: number, max: number) {
  const range = `Enter ${name} between ₹${min.toLocaleString("en-IN")} and ₹${max.toLocaleString("en-IN")}.`;
  if (value === null || !Number.isFinite(value) || value < min || value > max) return range;
  return Math.abs(value * 100 - Math.round(value * 100)) > 1e-6 ? "Use no more than two decimal places." : undefined;
}

/** The form for adding or changing one record. */
export function EditDialog({ title, save, isOpen, saving, busy, error, onSubmit, onClose, children }: {
  title: string; save: string; isOpen: boolean; saving: boolean; busy: boolean; error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void; onClose: () => void; children: ReactNode;
}) {
  const id = useId();
  const close = () => { if (!busy) onClose(); };
  return (
    <Dialog isOpen={isOpen} onOpenChange={(open) => { if (!open) close(); }} purpose="form" width={480}>
      <Layout
        header={<DialogHeader title={title} onOpenChange={close} />}
        content={
          <LayoutContent>
            <form id={id} aria-label={title} noValidate onSubmit={onSubmit}>
              <VStack gap={4}>
                {error && <Banner status="error" role="alert" title={error} />}
                <FormLayout defaultOptionality="required">{children}</FormLayout>
              </VStack>
            </form>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <HStack gap={2} hAlign="end">
              <Button label="Cancel" isDisabled={busy} onClick={close} />
              <Button label={save} variant="primary" type="submit" form={id} isLoading={saving} isDisabled={busy && !saving} />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
