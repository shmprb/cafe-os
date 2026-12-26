"use client";

import { VStack } from "@astryxdesign/core/Layout";

const rowLinks = ":is(tbody, li) a[href]";

/** Up and Down move between rows. Down from the search field enters the list. */
export function RowKeys(props: React.ComponentProps<typeof VStack>) {
  function move(event: React.KeyboardEvent<HTMLElement>) {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const from = event.target as HTMLElement;
    const search = from.matches("input[type=search]");
    if (!step || event.altKey || event.ctrlKey || event.metaKey || (!search && !from.matches(rowLinks))) return;
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(rowLinks)];
    const next = rows[search ? (step > 0 ? 0 : -1) : rows.indexOf(from) + step];
    const target = next ?? (step < 0 && !search ? event.currentTarget.querySelector<HTMLElement>("input[type=search]") : null);
    if (!target) return;
    event.preventDefault();
    target.focus();
  }
  return <VStack {...props} onKeyDown={move} />;
}
