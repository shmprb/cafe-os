"use client";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { List, ListItem } from "@astryxdesign/core/List";
import { VStack } from "@astryxdesign/core/Layout";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import s from "./rows.module.css";

/** A table where there is room. On narrower screens each record keeps every column, stacked under its first one. */
export function Rows<T extends Record<string, unknown>>({ data, columns, idKey, label, narrow = 767, verticalAlign }: {
  data: T[]; columns: TableColumn<T>[]; idKey: keyof T & string; label: string; narrow?: number; verticalAlign?: "top";
}) {
  const stacked = useMediaQuery(`(max-width: ${narrow}px)`);
  if (!stacked) return <Table data={data} columns={columns} idKey={idKey} verticalAlign={verticalAlign} hasHover aria-label={label} />;
  const cell = (column: TableColumn<T>, row: T) => column.renderCell ? column.renderCell(row) : <Text>{String(row[column.key] ?? "")}</Text>;
  const [first, ...rest] = columns;
  return (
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
  );
}
