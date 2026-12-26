"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { DateInput } from "@astryxdesign/core/DateInput";
import { HStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";

type Day = NonNullable<React.ComponentProps<typeof DateInput>["value"]>;

/** Changing either control loads that day straight away. */
export function OverviewFilters({ outlets, outlet, day, today }: { outlets: { id: string; name: string; active: boolean }[]; outlet: string; day: string; today: string }) {
  const router = useRouter();
  const [loading, load] = useTransition();
  const show = (next: { outlet: string; day: string }) => load(() => {
    const query = new URLSearchParams({ day: next.day });
    if (next.outlet) query.set("outlet", next.outlet);
    router.push("/protected/owner?" + query);
  });
  return (
    <HStack gap={3} vAlign="end" wrap="wrap">
      <Selector
        label="Outlet" width={200} isLoading={loading} value={outlet || "all"}
        options={[{ value: "all", label: "All outlets" }, ...outlets.map((entry) => ({ value: entry.id, label: entry.name + (entry.active ? "" : " (inactive)") }))]}
        onChange={(value) => show({ outlet: !value || value === "all" ? "" : value, day })}
      />
      <DateInput label="Date" width={200} value={day as Day} max={today as Day} onChange={(value) => value && show({ outlet, day: value })} />
    </HStack>
  );
}
