"use client";

import type { FormEvent } from "react";
import { Pencil } from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { MediaTheme } from "@astryxdesign/core/theme";
import { PageHeader } from "@/components/layout/page";
import { call, callOnce, type Outlet } from "@/lib/api";
import { limit } from "@/lib/validation/typed";
import { EditDialog, useEditor, useForm, useSave } from "./manage";
import s from "./objects.module.css";
import { ReceiptMode } from "./receipt-mode";

export function OutletPanel({ cafe, outlets }: { cafe: string; outlets: Outlet[] }) {
  const editor = useEditor<Outlet>();
  const { save, busy, locked, rowClass, error, setError } = useSave();

  function open(outlet: Outlet | null) {
    if (outlet || !editor.add.pending) setError("");
    editor.open(outlet);
  }

  return (
    <VStack gap={8}>
      <PageHeader title="Outlets">
        <Button label="Add outlet" variant="primary" isDisabled={locked} onClick={() => open(null)} />
      </PageHeader>
      {outlets.length ? (
        <MediaTheme mode="dark"><ul className={s.signs}>
          {outlets.map((outlet) => <li key={outlet.id} className={rowClass(outlet.id)}><div className={s.board} data-off={!outlet.active}>
            <Text as="p" type={outlet.name.length <= 24 ? "display-1" : "display-3"}>{outlet.name}</Text>
            <HStack gap={3} vAlign="end" hAlign="between">
              <VStack gap={2} hAlign="start">
                {!outlet.active && <Badge label="Inactive" />}
                <Text color="secondary">{outlet.numbering === "daily" ? "Receipt numbers restart each day" : "Every receipt number is unique"}</Text>
              </VStack>
              <div className={s.controls}><IconButton label={"Edit " + outlet.name} variant="ghost" icon={<Icon icon={Pencil} />} isDisabled={locked} onClick={() => open(outlet)} /></div>
            </HStack>
          </div></li>)}
        </ul></MediaTheme>
      ) : <EmptyState headingLevel={2} title="No outlets yet" description="Add the first one to use checkout." />}
      <OutletForm key={editor.key} outlet={editor.record} isLast={!outlets.some((outlet) => outlet.active && outlet.id !== editor.record?.id)} isOpen={editor.isOpen} busy={busy} error={error} onClose={editor.close} save={(details) => {
        const change = (target: string) => call<string>("cafe_manage_team", { c: cafe, op: "edit_outlet", target, ...details });
        const add = () => editor.add.save(details, (first, req) => callOnce<string>("cafe_manage_team", { c: cafe, op: "add_outlet", ...first, req }), change);
        void save(() => editor.record ? change(editor.record.id) : add(), editor.record ? "Outlet saved." : "Outlet added.", editor.close);
      }} />
    </VStack>
  );
}

function OutletForm({ outlet, isLast, isOpen, busy, error, onClose, save }: { outlet: Outlet | null; isLast: boolean; isOpen: boolean; busy: string; error: string; onClose: () => void; save: (details: Record<string, unknown>) => void }) {
  const { values, set, status, check } = useForm({ name: outlet?.name ?? "", active: outlet?.active ?? true }, {
    name: (value) => value.trim().length < 2 ? "Enter a name of at least 2 characters." : undefined,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (check(event.currentTarget)) save({ outlet_name: values.name.trim(), mode: new FormData(event.currentTarget).get("mode"), enabled: values.active });
  }

  return (
    <EditDialog title={outlet ? "Edit " + outlet.name : "Add an outlet"} save="Save outlet" isOpen={isOpen} saving={busy === "save"} busy={Boolean(busy)} error={error} onSubmit={submit} onClose={onClose}>
      <TextInput label="Outlet name" isRequired value={values.name} autoComplete="off" status={status("name")} onChange={(value) => set("name", limit(value, 100))} />
      <ReceiptMode value={outlet?.numbering} />
      {outlet && <Switch label="Active" description="Staff cannot use an inactive outlet at checkout." value={values.active} isDisabled={isLast && outlet.active} disabledMessage="Keep one active outlet." onChange={(value) => set("active", value)} />}
    </EditDialog>
  );
}
