"use client";

import { useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";
import { Link } from "@astryxdesign/core/Link";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { MediaTheme } from "@astryxdesign/core/theme";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { Dome } from "@/components/layout/brand";
import { PageHeader, PageSection } from "@/components/layout/page";
import { money } from "@/components/loyalty/format";
import { previewPoints } from "@/features/checkout/logic";
import { Rolling } from "@/features/commerce/rolling";
import { EditDialog, problem, report, useEditor, useSave } from "@/features/owner/manage";
import s from "@/features/owner/objects.module.css";
import { call, callOnce, type MenuItem, type Reward } from "@/lib/api";
import { RewardFields, rewardParams, rewardProblems, type RewardProblems } from "./reward-fields";
import { foodPicture } from "./picture";

const count = new Intl.NumberFormat("en-IN");
const sampleBill = 45000;

function Plate({ item }: { item: string }) {
  const art = foodPicture(item);
  // eslint-disable-next-line @next/next/no-img-element
  return art ? <img src={`/landing/${art}.webp`} width={480} height={480} alt="" /> : <Dome size={88} />;
}

export function RewardPanel({ cafe, rewards, rate, menu, photo }: { cafe: string; rewards: Reward[]; rate: number; menu: MenuItem[]; photo: string | null }) {
  const editor = useEditor<Reward>();
  const { run, save, busy, locked, rowClass, error, setError } = useSave();
  const [problems, setProblems] = useState<RewardProblems>({});
  const editing = editor.record;
  const available = menu.filter((item) => item.active);
  const canAdd = available.length > 0 || Boolean(photo);
  const list = [...rewards].sort((a, b) => a.cost - b.cost);

  function open(reward: Reward | null) {
    if (reward || !editor.add.pending) setError("");
    setProblems({});
    editor.open(reward);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!report(event.currentTarget, rewardProblems(form), setProblems)) return;
    const params = rewardParams(cafe, form);
    const change = (target: string) => call<string>("cafe_reward", { ...params, target });
    const add = () => editor.add.save(params, (first, req) => callOnce<string>("cafe_reward", { ...first, req }), change);
    void save(() => editing ? change(editing.id) : add(), editing ? "Reward saved." : "Reward added.", editor.close);
  }

  return (
    <VStack gap={8}>
      <PageHeader title="Rewards">
        <Button label="Add reward" variant="primary" isDisabled={locked || !canAdd} onClick={() => open(null)} />
      </PageHeader>
      {!canAdd && <Text as="p">Add an available item under <Link href="/protected/owner/menu">Menu</Link> to offer it as a reward.</Text>}
      <PageSection title="Earning points">
        <EarnRate key={rate} rate={rate} busy={Boolean(busy)} saving={busy === "rate"} save={(value) => void run("rate", () => call("cafe_set_earn_rate", { p_cafe: cafe, p_rate: value }), "Earn rate saved.")} />
      </PageSection>
      <PageSection title="What points buy" description="One reward per bill. The bill itself must reach the minimum, counted after discounts and before GST.">
        {list.length ? (
          <MediaTheme mode="dark"><div className={s.stage}><ol className={s.shelf} aria-label="Rewards, fewest points first">
            {list.map((reward) => <li key={reward.id} className={rowClass(reward.id)} data-off={!reward.active}>
              <div className={s.plate} aria-hidden="true"><Plate item={reward.item} /></div>
              <div className={s.rail} />
              <div className={s.caption}><Text as="p" display="block" justify="center" type="large" hasTabularNumbers weight="semibold">{count.format(reward.cost)} points</Text></div>
              <div className={s.caption}>
                <Text as="p" display="block" justify="center" weight="semibold">{reward.item}</Text>
                <Text as="p" display="block" justify="center" color="secondary">{reward.size}, on a bill of {money(reward.minimum)} or more</Text>
                {!reward.active && <Badge label="Paused" />}
              </div>
              <div className={s.controls}>
                <Switch
                  label={`${reward.item} can be claimed`} isLabelHidden
                  value={busy === reward.id ? !reward.active : reward.active} isLoading={busy === reward.id} isDisabled={locked && busy !== reward.id}
                  onChange={() => void run(reward.id, () => call("cafe_reward", { c: cafe, op: reward.active ? "pause" : "resume", target: reward.id }), reward.active ? `${reward.item} is paused.` : `${reward.item} can be claimed again.`)}
                />
                <IconButton label={"Edit " + reward.item} variant="ghost" icon={<Icon icon={Pencil} />} isDisabled={locked} onClick={() => open(reward)} />
              </div>
            </li>)}
          </ol></div></MediaTheme>
        ) : <EmptyState title="No rewards yet" description="Add one and customers can ask for it at checkout once they have the points." />}
      </PageSection>
      <EditDialog title={editing ? "Edit " + editing.item : "Add a reward"} save="Save reward" isOpen={editor.isOpen} saving={busy === "save"} busy={Boolean(busy)} error={error} onSubmit={submit} onClose={editor.close}>
        <RewardFields menu={available} photo={photo} key={editor.key} reward={editing ?? undefined} problems={problems} />
      </EditDialog>
    </VStack>
  );
}

function EarnRate({ rate, busy, saving, save }: { rate: number; busy: boolean; saving: boolean; save: (rate: number) => void }) {
  const [typed, setTyped] = useState<number | null>(rate);
  const value = typed !== null && Number.isInteger(typed) && typed >= 0 && typed <= 30 ? typed : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (value === null) event.currentTarget.querySelector("input")?.focus();
    else if (value !== rate) save(value);
  }

  return (
    <form noValidate onSubmit={submit}>
      <VStack gap={3} maxWidth={640}>
        <HStack gap={3} vAlign="end" wrap="wrap">
          <NumberInput
            label="Points for every ₹100 before GST" width={280} isIntegerOnly hasClear isWheelEnabled={false} units="points"
            value={typed} status={problem(value === null ? "Use a whole number from 0 to 30." : undefined)} isDisabled={busy}
            onChange={setTyped} onEntryErrorChange={(wrong) => { if (wrong) setTyped(null); }}
          />
          <Button label="Save rate" type="submit" isLoading={saving} isDisabled={(busy && !saving) || value === rate} />
        </HStack>
        {value !== null && value > 0 && <VStack gap={0.5} aria-hidden="true">
          <Text type="display-1"><Rolling value={previewPoints(sampleBill, value)} /></Text>
          <Text color="secondary">points on a {money(sampleBill)} bill, ready to use the next day</Text>
        </VStack>}
        {value === 0 && <Text as="p" color="secondary" aria-hidden="true">At 0, customers earn no points.</Text>}
        <VisuallyHidden aria-live="polite">
          {value === null ? "" : value === 0 ? "At 0, customers earn no points." : `A ${money(sampleBill)} bill earns ${count.format(previewPoints(sampleBill, value))} points, ready to use the next day.`}
        </VisuallyHidden>
        {value !== null && value !== rate && <Text as="p" color="secondary">Saving cancels reward requests that customers have not approved yet. Rewards already approved are not affected.</Text>}
      </VStack>
    </form>
  );
}
