"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxList, CheckboxListItem } from "@astryxdesign/core/CheckboxList";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { PageHeader, PageSection } from "@/components/layout/page";
import { EditDialog, isEmail, useEditor, useForm, useSave } from "@/features/owner/manage";
import s from "@/features/owner/objects.module.css";
import { call, type Outlet } from "@/lib/api";
import { limit } from "@/lib/validation/typed";

type Person = { id: string; email: string; outlets: string[] };
type Invite = { id: string; email: string; outlet: string; expires: string };
export type Team = { staff: Person[]; invites: Invite[] };

const date = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

export function TeamPanel({ cafe, outlets, team }: { cafe: string; outlets: Outlet[]; team: Team }) {
  const showToast = useToast();
  const { run, save, busy, locked, rowClass, error, setError } = useSave();
  const [issued, setIssued] = useState<{ email: string; code: string }>();
  const inviting = useEditor<null>();
  const access = useEditor<Person>();
  const revoking = useEditor<Person>();
  const cancelling = useEditor<Invite>();
  const active = outlets.filter((outlet) => outlet.active);
  const outletName = (id: string) => outlets.find((outlet) => outlet.id === id)?.name ?? "Outlet unavailable";

  useEffect(() => {
    function clearOnLeave() { setIssued(undefined); }
    window.addEventListener("pagehide", clearOnLeave);
    return () => window.removeEventListener("pagehide", clearOnLeave);
  }, []);

  function invite(email: string, outlet: string) {
    void save(async () => {
      const code = await call<string>("cafe_invite_staff", { p_cafe: cafe, p_outlet: outlet, p_email: email });
      setIssued({ email, code });
    }, "Invitation created.", inviting.close);
  }

  async function revoke() {
    const person = revoking.record;
    if (!person) return;
    await run("revoke", () => call("cafe_revoke_staff", { p_cafe: cafe, p_user: person.id }), `${person.email} no longer has access.`);
    revoking.close();
  }

  async function cancelInvite() {
    const entry = cancelling.record;
    if (!entry) return;
    await run("cancel", async () => {
      await call("cafe_manage_team", { c: cafe, op: "cancel_invite", target: entry.id });
      if (issued?.email === entry.email) setIssued(undefined);
    }, "Invitation cancelled.");
    cancelling.close();
  }

  return (
    <VStack gap={8}>
      <PageHeader title="Team">
        {active.length > 0 && <Button label="Invite someone" variant="primary" isDisabled={locked} onClick={() => { setError(""); inviting.open(null); }} />}
      </PageHeader>
      {!active.length && <Banner status="info" title="Staff work at an active outlet" description="Add an outlet or make one active, then invite people to it." endContent={<Button label="Open Outlets" size="sm" href="/protected/owner/outlets" />} />}
      {issued && <Banner
        status="success" collapsible={false}
        title={`Send this code to ${issued.email}`}
        description="They sign up or sign in to Maître with that address and enter the code. Copy it now: it is not shown again after you leave this page."
        endContent={<Button label="Hide code" size="sm" onClick={() => setIssued(undefined)} />}
      >
        <CodeBlock
          aria-label="Invitation code" code={issued.code} hasLanguageLabel={false} isWrapped width="100%"
          onCopy={() => showToast({ body: "Invitation code copied." })}
          onCopyError={() => showToast({ type: "error", body: "The browser blocked copying. Select the code and copy it." })}
        />
      </Banner>}
      <PageSection title="Staff">
        {team.staff.length ? (
          <ul className={s.badges}>
            {team.staff.map((person) => <li key={person.id} className={rowClass(person.id)}><div className={s.badge}>
              <Text as="p" type="large" weight="semibold">{person.email}</Text>
              <HStack gap={2} vAlign="end" hAlign="between">
                <Text color="secondary">{person.outlets.map(outletName).join(", ") || "No outlet"}</Text>
                <div className={s.controls}><MoreMenu label={`Actions for ${person.email}`} isDisabled={locked} alignment="end" items={[
                  { label: "Change outlets", isDisabled: !active.length, onClick: () => { setError(""); access.open(person); } },
                  { label: "Revoke access", onClick: () => revoking.open(person) },
                ]} /></div>
              </HStack>
            </div></li>)}
          </ul>
        ) : <EmptyState title="Nobody has joined yet" description="Invite someone and they appear here once they accept." />}
      </PageSection>
      {team.invites.length > 0 && <PageSection title="Invited, not joined yet">
        <ul className={s.badges}>
          {team.invites.map((entry) => <li key={entry.id}><div className={s.badge} data-invited="true">
            <VStack gap={1}>
              <Text as="p" type="large" weight="semibold">{entry.email}</Text>
              <Text as="p" color="secondary">{outletName(entry.outlet)}. Code expires {date.format(new Date(entry.expires))}.</Text>
            </VStack>
            <div className={s.controls}><Button label="Cancel invitation" aria-label={`Cancel invitation for ${entry.email}`} size="sm" isDisabled={locked} onClick={() => cancelling.open(entry)} /></div>
          </div></li>)}
        </ul>
      </PageSection>}
      <InviteForm key={"invite" + inviting.key} outlets={active} isOpen={inviting.isOpen} busy={busy} error={error} onClose={inviting.close} save={invite} />
      <AccessForm key={"access" + access.key} person={access.record} outlets={active} isOpen={access.isOpen} busy={busy} error={error} onClose={access.close}
        save={(assignments) => void save(() => call("cafe_manage_team", { c: cafe, op: "assign", target: access.record?.id, assignments }), "Outlet access saved.", access.close)} />
      <AlertDialog
        isOpen={revoking.isOpen} onOpenChange={(open) => { if (!open && !busy) revoking.close(); }}
        title="Revoke access?" description={`${revoking.record?.email} will lose access to every outlet. To bring them back, send a new invitation.`}
        actionLabel="Revoke access" cancelLabel="Keep access" isActionLoading={busy === "revoke"} onAction={() => void revoke()}
      />
      <AlertDialog
        isOpen={cancelling.isOpen} onOpenChange={(open) => { if (!open && !busy) cancelling.close(); }}
        title="Cancel this invitation?" description={`The code sent to ${cancelling.record?.email} will stop working.`}
        actionLabel="Cancel invitation" cancelLabel="Keep invitation" isActionLoading={busy === "cancel"} onAction={() => void cancelInvite()}
      />
    </VStack>
  );
}

function InviteForm({ outlets, isOpen, busy, error, onClose, save }: { outlets: Outlet[]; isOpen: boolean; busy: string; error: string; onClose: () => void; save: (email: string, outlet: string) => void }) {
  const { values, set, status, check } = useForm({ email: "", outlet: outlets[0]?.id ?? "" }, {
    email: (value) => isEmail(value) ? undefined : "Enter their full email address.",
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (check(event.currentTarget)) save(values.email.trim().toLowerCase(), values.outlet);
  }

  return (
    <EditDialog title="Invite someone" save="Create invitation" isOpen={isOpen} saving={busy === "save"} busy={Boolean(busy)} error={error} onSubmit={submit} onClose={onClose}>
      <TextInput label="Staff email" type="email" isRequired autoComplete="off" value={values.email} status={status("email")} onChange={(value) => set("email", limit(value, 254))} />
      <Selector label="First outlet" isRequired width="100%" value={values.outlet} options={outlets.map((outlet) => ({ value: outlet.id, label: outlet.name }))} onChange={(value) => value && set("outlet", value)} />
    </EditDialog>
  );
}

function AccessForm({ person, outlets, isOpen, busy, error, onClose, save }: { person: Person | null; outlets: Outlet[]; isOpen: boolean; busy: string; error: string; onClose: () => void; save: (outlets: string[]) => void }) {
  const { values, set, status, check } = useForm({ chosen: outlets.filter((outlet) => person?.outlets.includes(outlet.id)).map((outlet) => outlet.id) }, {
    chosen: (value) => value.length ? undefined : "Choose at least one outlet, or revoke access instead.",
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (check(event.currentTarget)) save(values.chosen);
  }

  return (
    <EditDialog title="Change outlets" save="Save outlets" isOpen={isOpen} saving={busy === "save"} busy={Boolean(busy)} error={error} onSubmit={submit} onClose={onClose}>
      <CheckboxList label={`Outlets for ${person?.email ?? ""}`} isRequired value={values.chosen} status={status("chosen")} onChange={(value) => set("chosen", value)}>
        {outlets.map((outlet) => <CheckboxListItem key={outlet.id} value={outlet.id} label={outlet.name} />)}
      </CheckboxList>
    </EditDialog>
  );
}
