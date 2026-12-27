"use client";

import { useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Switch } from "@astryxdesign/core/Switch";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Token } from "@astryxdesign/core/Token";
import { PageHeader } from "@/components/layout/page";
import { money } from "@/components/loyalty/format";
import { step, useStepFocus } from "@/components/layout/step-focus";
import { EditDialog, rupeeProblem, useEditor, useForm, useSave } from "@/features/owner/manage";
import s from "@/features/owner/objects.module.css";
import { call, callOnce, type MenuItem } from "@/lib/api";
import { limit } from "@/lib/validation/typed";

export function MenuPanel({ cafe, name, items }: { cafe: string; name: string; items: MenuItem[] }) {
  const editor = useEditor<MenuItem>();
  const area = useStepFocus();
  const [find, setFind] = useState("");
  const { run, save, busy, locked, rowClass, error, setError } = useSave();
  const groups = [...new Set(items.map((item) => item.category))];
  const long = items.length > 12;
  const term = long ? find.trim().toLowerCase() : "";
  const shown = term ? items.filter((item) => [item.name, item.category, item.description].some((text) => text.toLowerCase().includes(term))) : items;
  const paused = items.filter((item) => !item.active).length;

  function open(item: MenuItem | null) {
    if (item || !editor.add.pending) setError("");
    editor.open(item);
  }

  function toggle(item: MenuItem) {
    void run(item.id, () => call<string>("cafe_menu_manage", { c: cafe, op: item.active ? "pause" : "resume", target: item.id }), item.active ? `${item.name} is paused.` : `${item.name} is back on the menu.`);
  }

  return (
    <VStack gap={8} ref={area}>
      <PageHeader title="Menu" description="Customers see this list when they scan a table QR. Enter final prices: points are counted on the order total they pay.">
        <Button label="Add item" variant="primary" isDisabled={locked} onClick={() => open(null)} />
      </PageHeader>
      {!items.length && <EmptyState headingLevel={2} title="The menu is empty" description="Add the first item and customers can order it from their table." />}
      {items.length > 0 && <VStack gap={3}>
        {long && <VStack maxWidth={480}><TextInput label="Find an item" type="search" hasClear width="100%" value={find} onChange={setFind} /></VStack>}
        <Text color="secondary" role={term ? "status" : undefined}>{term ? `${shown.length} of ${items.length} items` : `${items.length} ${items.length === 1 ? "item" : "items"}${paused ? `, ${paused} paused` : ""}`}</Text>
        {long && !term && groups.length > 1 && <HStack as="nav" aria-label="Menu sections" gap={4} wrap="wrap">{groups.map((group, index) => <Link key={group} href={"#menu-" + index}>{group}</Link>)}</HStack>}
      </VStack>}
      {term && !shown.length && <EmptyState headingLevel={2} title={`Nothing on the menu matches “${find.trim()}”`} actions={<Button label="Show the whole menu" onClick={() => setFind("")} />} />}
      {shown.length > 0 && <div className={s.desk} {...step}><div className={s.sheet} data-spread={shown.length > 5 && groups.length > 1}>
        <VStack gap={8}>
          <Text as="p" type="display-1" justify="center">{name}</Text>
          <div className={s.courses}>{groups.map((group, index) => {
            const list = shown.filter((item) => item.category === group);
            return list.length > 0 && <section id={"menu-" + index} key={group}>
              <Heading level={2}>{group}</Heading>
              <ul className={s.menu}>
                {list.map((item) => <li key={item.id} className={rowClass(item.id)} data-off={!item.active}><div className={s.dish}>
                  <Text className={s.name} weight="semibold" color={item.active ? "primary" : "secondary"}><span className={s.struck}>{item.name}</span></Text>
                  <span className={s.leader} aria-hidden="true" />
                  <Text className={s.price} hasTabularNumbers weight="semibold" color={item.active ? "primary" : "secondary"}>{money(item.price)}</Text>
                  {(item.description || !item.active) && <div className={s.about}>
                    {item.description && <Text as="p" display="block" color="secondary">{item.description}</Text>}
                    {!item.active && <Badge label="Paused" />}
                  </div>}
                  <div className={s.controls}><Switch label={item.name + " available to order"} isLabelHidden value={busy === item.id ? !item.active : item.active} isLoading={busy === item.id} isDisabled={locked && busy !== item.id} onChange={() => toggle(item)} /></div>
                  <div className={s.edit}><IconButton label={"Edit " + item.name} variant="ghost" icon={<Icon icon={Pencil} />} isDisabled={locked} onClick={() => open(item)} /></div>
                </div></li>)}
              </ul>
            </section>;
          })}</div>
        </VStack>
      </div></div>}
      <ItemForm key={editor.key} item={editor.record} groups={groups} isOpen={editor.isOpen} busy={busy} error={error} onClose={editor.close} save={(details) => {
        const change = (target: string) => call<string>("cafe_menu_manage", { c: cafe, op: "save", target, ...details });
        const add = () => editor.add.save(details, (first, req) => callOnce<string>("cafe_menu_manage", { c: cafe, op: "save", ...first, req }), change);
        void save(() => editor.record ? change(editor.record.id) : add(), editor.record ? "Menu item saved." : "Menu item added.", editor.close);
      }} />
    </VStack>
  );
}

function ItemForm({ item, groups, isOpen, busy, error, onClose, save }: { item: MenuItem | null; groups: string[]; isOpen: boolean; busy: string; error: string; onClose: () => void; save: (details: Record<string, unknown>) => void }) {
  const { values, set, status, check } = useForm({
    name: item?.name ?? "", price: (item ? item.price / 100 : null) as number | null, description: item?.description ?? "", category: item?.category ?? "", active: item?.active ?? true,
  }, {
    name: (value) => value.trim() ? undefined : "Enter the item name.",
    price: (value) => rupeeProblem(value, "a menu price", 1, 1000000),
    category: (value) => value.trim() ? undefined : "Enter a category, such as Mains or Drinks.",
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!check(event.currentTarget) || values.price === null) return;
    save({ item_name: values.name.trim(), description: values.description.trim(), category: values.category.trim(), price: Math.round(values.price * 100), enabled: values.active });
  }

  return (
    <EditDialog title={item ? "Edit " + item.name : "Add a menu item"} save="Save item" isOpen={isOpen} saving={busy === "save"} busy={Boolean(busy)} error={error} onSubmit={submit} onClose={onClose}>
      <TextInput label="Item name" isRequired value={values.name} autoComplete="off" status={status("name")} onChange={(value) => set("name", limit(value, 100))} />
      <NumberInput label="Menu price (₹)" isRequired hasClear step={0.01} isWheelEnabled={false} value={values.price} status={status("price")} onChange={(value) => set("price", value)} onEntryErrorChange={(wrong) => { if (wrong) set("price", null); }} />
      <TextInput label="Description" isOptional value={values.description} autoComplete="off" onChange={(value) => set("description", limit(value, 240))} />
      <VStack gap={2}>
        <TextInput label="Category" isRequired value={values.category} placeholder="Starters, Mains, Drinks" autoComplete="off" status={status("category")} onChange={(value) => set("category", limit(value, 40))} />
        {groups.length > 0 && <HStack gap={1} wrap="wrap" role="group" aria-label="Categories in use">{groups.map((group) => <Token key={group} label={group} onClick={() => set("category", group)} />)}</HStack>}
      </VStack>
      <Switch label="Available to order" value={values.active} onChange={(value) => set("active", value)} />
    </EditDialog>
  );
}
