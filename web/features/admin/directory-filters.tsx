"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Toolbar } from "@astryxdesign/core/Toolbar";
import { directoryFilters, directoryHref } from "@/lib/validation/admin";
import { limit } from "@/lib/validation/typed";

const states = [
  { value: "all", label: "Any status" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];
const reviews = [
  { value: "all", label: "Any review" },
  { value: "pending", label: "To review" },
  { value: "needs_changes", label: "Needs corrections" },
  { value: "reviewed", label: "Manually reviewed" },
  { value: "unsubmitted", label: "Not submitted" },
];

export function DirectoryFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const [pending, start] = useTransition();
  const { p_search: search, p_state: state, p_review: review } = directoryFilters(Object.fromEntries(params));
  const [text, setText] = useState(search);
  const [asked, setAsked] = useState(search);

  // Browser Back changes the address without touching the field.
  if (!pending && asked !== search) {
    setAsked(search);
    setText(search);
  }

  function apply(change: { q?: string; state?: string | null; review?: string | null }) {
    const next = directoryFilters({ q: text, state, review, ...change } as Record<string, string>);
    setAsked(next.p_search);
    start(() => router.push(directoryHref(next), { scroll: false }));
  }

  return (
    <form role="search" method="get" action="/admin/businesses" aria-busy={pending} onSubmit={(event) => { event.preventDefault(); apply({}); }}>
      <Toolbar
        label="Filter businesses"
        gap={2}
        startContent={<HStack gap={2} vAlign="center" wrap="wrap">
          <TextInput label="Search businesses" isLabelHidden type="search" htmlName="q" width={300} startIcon="search" value={text} placeholder="Name or full business ID" autoComplete="off" hasSpellCheck={false} onChange={(value) => setText(limit(value, 100))} />
          <Button type="submit" label="Search" isLoading={pending} />
          <Selector label="Status" isLabelHidden htmlName="state" width={150} value={state} options={states} onChange={(value) => apply({ state: value })} />
          <Selector label="Manual review" isLabelHidden htmlName="review" width={180} value={review} options={reviews} onChange={(value) => apply({ review: value })} />
          {(search || state !== "all" || review !== "all") && <Button variant="ghost" label="Clear filters" onClick={() => { setText(""); apply({ q: "", state: "all", review: "all" }); }} />}
        </HStack>}
      />
    </form>
  );
}
