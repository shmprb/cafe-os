"use client";

import { useState, type FormEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import { Pencil } from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, Layout, LayoutContent, LayoutFooter, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { useHydrated } from "@/components/auth/use-hydrated";
import { PageHeader, PageSection } from "@/components/layout/page";
import { EditDialog, useEditor, useForm, useSave } from "@/features/owner/manage";
import s from "@/features/owner/objects.module.css";
import { call, callOnce, type DiningTable, type Outlet } from "@/lib/api";
import { limit } from "@/lib/validation/typed";
import { TableQr } from "./table-qr";
import "./print.css";

/** What is printed, and what the owner sees before printing. */
function TableCard({ cafe, place, table, url }: { cafe: string; place: string; table: DiningTable; url: string }) {
  return (
    <Card padding={6}>
      <VStack gap={4}>
        <VStack gap={0.5}><Text weight="semibold">{cafe}</Text><Text color="secondary">{place}</Text></VStack>
        <Text as="p" type={table.label.length <= 12 ? "display-1" : "display-3"}>{table.label}</Text>
        <TableQr url={url} label={table.label} />
        <VStack gap={0.5}><Text type="large" weight="semibold">Scan to order</Text><Text color="secondary">Pay at the counter. New here? Ask our staff to add you first.</Text></VStack>
      </VStack>
    </Card>
  );
}

export function TablePanel({ cafe, name, outlets, tables, origin }: { cafe: string; name: string; outlets: Outlet[]; tables: DiningTable[]; origin: string }) {
  const hydrated = useHydrated();
  const active = outlets.filter((outlet) => outlet.active);
  const { run, save, busy, locked, rowClass, isSettled, error, setError } = useSave();
  const editor = useEditor<DiningTable>();
  const [created, setCreated] = useState("");
  const card = useEditor<DiningTable>();
  const [only, setOnly] = useState("");
  const cafeUrl = `${origin}/my/menu?c=${cafe}`;
  const url = (table: DiningTable) => `${origin}/my/order?t=${table.token}`;
  const place = (table: DiningTable) => outlets.find((outlet) => outlet.id === table.outlet_id)?.name ?? table.outlet;
  const takesOrders = (table: DiningTable) => table.active && active.some((outlet) => outlet.id === table.outlet_id);
  const printed = tables.filter((table) => takesOrders(table) && (!only || only === table.id));

  function print(id: string) {
    flushSync(() => setOnly(id));
    window.print();
    setOnly("");
  }

  function open(table: DiningTable | null) {
    if (table || !editor.add.pending) setError("");
    setCreated("");
    editor.open(table);
  }

  function toggle(table: DiningTable) {
    setCreated("");
    void run(table.id, () => call<string>("cafe_manage_table", { c: cafe, op: table.active ? "pause" : "resume", target: table.id }), table.active ? `${table.label} is paused.` : `${table.label} is taking orders again.`);
  }

  return (
    <VStack gap={8}>
      <PageHeader title="Tables & QR" description="Print a card for each table. Customers scan it, sign in with the email linked to their points, and order. They pay at the counter.">
        <HStack gap={2} wrap="wrap">
          {tables.some(takesOrders) && <Button label="Print all cards" isDisabled={locked} onClick={() => print("")} />}
          {active.length > 0 && <Button label="Add table" variant="primary" isDisabled={locked} onClick={() => open(null)} />}
        </HStack>
      </PageHeader>
      <PageSection title="Café QR code" description="Display this code at the counter. Customers can browse the menu and sign in to see their points.">
        <HStack gap={4} wrap="wrap" vAlign="center">
          <div style={{ width: 180, background: "white", color: "black" }}>
            <TableQr url={cafeUrl} label={name} />
          </div>
          <VStack gap={2}>
            <Text weight="semibold">{name}</Text>
            <HStack gap={2} wrap="wrap">
              <Button label="Print café QR" onClick={() => print("cafe")} />
              <Button label="Open customer menu" href={cafeUrl} />
            </HStack>
          </VStack>
        </HStack>
      </PageSection>
      {!active.length && <Banner status="info" title="Tables belong to an active outlet" description="Add an outlet or make one active, then come back." endContent={<Button label="Open Outlets" size="sm" href="/protected/owner/outlets" />} />}
      {!tables.length && active.length > 0 && <EmptyState headingLevel={2} title="No tables yet" description="Add one and its card is ready to print." />}
      {outlets.map((outlet) => {
        const list = tables.filter((table) => table.outlet_id === outlet.id);
        return list.length > 0 && <PageSection key={outlet.id} title={outlet.name} description={`${list.length} ${list.length === 1 ? "table" : "tables"}${outlet.active ? "" : ". This outlet is inactive, so its tables do not take orders."}`}>
          <ul className={s.tables}>
            {list.map((table) => <li key={table.id} className={rowClass(table.id)} data-off={!takesOrders(table)}>
              <div className={s.stand}>
                <TableQr url={url(table)} isNew={created === table.id && isSettled(table.id)} />
                <Text as="p" display="block" justify="center" weight="semibold">Scan to order</Text>
              </div>
              <div className={s.head}>
                <HStack gap={2} vAlign="center" wrap="wrap"><Text type="large" weight="semibold">{table.label}</Text>{!table.active && <Badge label="Paused" />}</HStack>
                <div className={s.edit}><IconButton label={`Rename ${table.label}`} variant="ghost" icon={<Icon icon={Pencil} />} isDisabled={locked} onClick={() => open(table)} /></div>
              </div>
              <div className={s.controls}>
                <Button label="QR card" aria-label={`QR card for ${table.label}`} size="sm" isDisabled={locked} onClick={() => card.open(table)} />
                <Switch label={`${table.label} takes orders`} isLabelHidden value={busy === table.id ? !table.active : table.active} isLoading={busy === table.id} isDisabled={locked && busy !== table.id} onChange={() => toggle(table)} />
              </div>
            </li>)}
          </ul>
        </PageSection>;
      })}
      <TableForm key={"form" + editor.key} table={editor.record} outlets={active} isOpen={editor.isOpen} isPlaced={editor.add.pending} busy={busy} error={error} onClose={editor.close} save={(details) => void save(
        async () => {
          const change = (target: string) => call<string>("cafe_manage_table", { c: cafe, op: "edit", target, label: details.label });
          if (editor.record) return change(editor.record.id);
          const id = await editor.add.save(details, (first, req) => callOnce<string>("cafe_manage_table", { c: cafe, op: "add", ...first, req }), change);
          setCreated(id);
          return id;
        },
        editor.record ? "Table renamed. Print its card again." : "Table added. Its card is ready to print.",
        editor.close,
      )} />
      <QrDialog card={card} takesOrders={Boolean(card.record && takesOrders(card.record))} print={print} url={card.record ? url(card.record) : ""}>
        {card.record && <TableCard cafe={name} place={place(card.record)} table={card.record} url={url(card.record)} />}
      </QrDialog>
      {hydrated && createPortal(
        <div className="print-cards">
          {only === "cafe" && <div className="print-card">
            <Card padding={6}>
              <VStack gap={3}>
                <Text type="display-3">{name}</Text>
                <TableQr url={cafeUrl} label={name} />
                <Text type="large" weight="semibold">Scan for our menu and your points</Text>
              </VStack>
            </Card>
          </div>}
          {printed.map((table) => <div className="print-card" key={table.id}><TableCard cafe={name} place={place(table)} table={table} url={url(table)} /></div>)}</div>,
        document.body,
      )}
    </VStack>
  );
}

function QrDialog({ card, takesOrders, print, url, children }: { card: ReturnType<typeof useEditor<DiningTable>>; takesOrders: boolean; print: (id: string) => void; url: string; children: React.ReactNode }) {
  const showToast = useToast();
  const table = card.record;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      showToast({ body: "Table link copied." });
    } catch {
      showToast({ type: "error", body: "The browser blocked copying. Select the link and copy it." });
    }
  }

  return (
    <Dialog isOpen={card.isOpen} onOpenChange={(open) => { if (!open) card.close(); }} width={400} maxHeight="90dvh">
      {table && <Layout
        header={<DialogHeader title={table.label} onOpenChange={card.close} />}
        content={
          <LayoutContent>
            <VStack gap={4}>
              {!takesOrders && <Banner status="warning" title={table.active ? "This outlet is inactive" : "Paused"} description="This QR does not take orders." />}
              {children}
              <HStack gap={2} vAlign="end">
                <StackItem size="fill"><TextInput label={`Order link for ${table.label}`} isReadOnly value={url} width="100%" /></StackItem>
                <Button label="Copy link" onClick={() => void copy()} />
              </HStack>
            </VStack>
          </LayoutContent>
        }
        footer={takesOrders ? <LayoutFooter><HStack hAlign="end"><Button label="Print card" variant="primary" onClick={() => print(table.id)} /></HStack></LayoutFooter> : undefined}
      />}
    </Dialog>
  );
}

function TableForm({ table, outlets, isOpen, isPlaced, busy, error, onClose, save }: { table: DiningTable | null; outlets: Outlet[]; isOpen: boolean; /** It may already stand at the outlet first chosen, and a table cannot move. */ isPlaced: boolean; busy: string; error: string; onClose: () => void; save: (details: { outlet: string; label: string }) => void }) {
  const { values, set, status, check } = useForm({ outlet: outlets[0]?.id ?? "", label: table?.label ?? "" }, {
    label: (value) => value.trim() ? undefined : "Enter a table name.",
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (check(event.currentTarget)) save({ outlet: values.outlet, label: values.label.trim() });
  }

  return (
    <EditDialog title={table ? "Rename " + table.label : "Add a table"} save={table ? "Save name" : "Save table"} isOpen={isOpen} saving={busy === "save"} busy={Boolean(busy)} error={error} onSubmit={submit} onClose={onClose}>
      {!table && <Selector label="Outlet" isRequired width="100%" isDisabled={isPlaced} disabledMessage="The first try may already be saved at this outlet." value={values.outlet} options={outlets.map((outlet) => ({ value: outlet.id, label: outlet.name }))} onChange={(value) => value && set("outlet", value)} />}
      <TextInput label="Table name" isRequired value={values.label} placeholder="Table 12 or Window seat" autoComplete="off" status={status("label")} onChange={(value) => set("label", limit(value, 30))} />
    </EditDialog>
  );
}
