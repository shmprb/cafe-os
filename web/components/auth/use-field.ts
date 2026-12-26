"use client";

import { useId, useLayoutEffect, useState } from "react";

const element = (id: string) => document.getElementById(id) as HTMLInputElement | null;

/** One text field: its value, the most characters it takes, and what is wrong with it. */
export function useField(limit: number, clean?: (text: string) => string) {
  const id = useId();
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState("");
  const change = (text: string) => {
    setValue((clean ? clean(text) : text).slice(0, limit));
    setProblem("");
  };

  // Keeps what was typed or filled in before the page was ready.
  useLayoutEffect(() => {
    const typed = element(id)?.value;
    if (typed) queueMicrotask(() => setValue(typed.slice(0, limit)));
  }, [id, limit]);

  return {
    id, value, change, setProblem,
    status: problem ? { type: "error" as const, message: problem } : undefined,
  };
}

export type Field = ReturnType<typeof useField>;

/** Shows every problem on its field and moves to the first one. True when there is none. */
export function passes(...checks: [Pick<Field, "id" | "setProblem">, string | false | undefined][]) {
  for (const [field, problem] of checks) field.setProblem(problem || "");
  const first = checks.find(([, problem]) => problem);
  if (first) element(first[0].id)?.focus();
  return !first;
}

export function emailProblem(field: Field) {
  if (!field.value.trim()) return "Enter your email address.";
  return element(field.id)?.validity.typeMismatch && "Enter a full email address, like name@example.com.";
}

export function passwordProblem(field: Field, fresh = false) {
  if (!field.value) return fresh ? "Choose a password." : "Enter your password.";
  return fresh && field.value.length < 10 && "Use at least 10 characters for your password.";
}

export function codeProblem(field: Field) {
  return !/^[0-9]{6}$/.test(field.value) && "Enter the six digits of the code.";
}

export const digits = (text: string) => text.replace(/\D/g, "");
