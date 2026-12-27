"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { List, ListItem } from "@astryxdesign/core/List";
import { VStack } from "@astryxdesign/core/Layout";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { useNarrow } from "./width";
import s from "./rows.module.css";

const controlName = (control: Element) => control.getAttribute("href") ?? control.getAttribute("aria-label") ?? control.textContent;

/**
 * Shows its table where the table has the `needs` pixels it asks for, and `stacked` everywhere else.
 * When one replaces the other, on turning a tablet for example, the keyboard stays on the same control.
 */
export function Fit({ needs, stacked, children }: { needs: number; stacked: ReactNode; children: ReactNode }) {
  const [box, narrow] = useNarrow(needs);
  const inside = useRef<HTMLDivElement>(null);
  const held = useRef<{ name: string | null; place: number } | null>(null);
  const alike = (name: string | null) => [...(inside.current?.querySelectorAll<HTMLElement>("a[href], button") ?? [])].filter((control) => controlName(control) === name);
  useLayoutEffect(() => {
    if (!held.current || document.activeElement !== document.body) return;
    const { name, place } = held.current;
    alike(name)[place]?.focus();
  }, [narrow]);
  return (
    <div ref={box} className={s.box}>
      <div
        ref={inside}
        onFocus={({ target }) => { const name = controlName(target); held.current = { name, place: alike(name).indexOf(target) }; }}
        onBlur={() => { held.current = null; }}
      >
        {narrow ? stacked : children}
      </div>
    </div>
  );
}

/** What one column needs for a date, a status or an amount on one line. */
const columnWidth = 124;

/**
 * A complete table where it has the room, or complete rows: each record keeps every column, stacked under its first one.
 * `narrow` is the width in pixels this table needs, for one whose columns ask for more or less than usual.
 */
export function Rows<T extends Record<string, unknown>>({ data, columns, idKey, label, narrow = columns.length * columnWidth, verticalAlign }: {
  data: T[]; columns: TableColumn<T>[]; idKey: keyof T & string; label: string; narrow?: number; verticalAlign?: "top";
}) {
  const cell = (column: TableColumn<T>, row: T) => column.renderCell ? column.renderCell(row) : <Text>{String(row[column.key] ?? "")}</Text>;
  const [first, ...rest] = columns;
  return (
    <Fit needs={narrow} stacked={
      <List hasDividers edge="flush" aria-label={label}>
        {data.map((row) => (
          <ListItem key={String(row[idKey])} label={
            <VStack gap={2}>
              {cell(first, row)}
              <dl className={s.facts}>
                {rest.map((column) => {
                  const value = cell(column, row);
                  return value && <div key={column.key}><dt><Text color="secondary">{column.header}</Text></dt><dd>{value}</dd></div>;
                })}
              </dl>
            </VStack>
          } />
        ))}
      </List>
    }>
      <Table data={data} columns={columns} idKey={idKey} verticalAlign={verticalAlign} hasHover aria-label={label} />
    </Fit>
  );
}
