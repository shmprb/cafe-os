"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Star, type LucideProps } from "lucide-react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { PageSection } from "@/components/layout/page";
import { explain } from "@/features/portal/freshness";
import { call } from "@/lib/api";
import { useLive } from "@/lib/live";
import { limit, wholeNumber } from "@/lib/validation/typed";
import { Share, useProblems, Voucher, type Brand } from "./shared";
export type Member = {
  brand: Brand | null;
  invite: string | null;
  friends: number;
  joined: boolean;
  sms: boolean;
  whatsapp: boolean;
  birthday: string | null;
  anniversary: string | null;
  offers: {
    id: string;
    title: string;
    body: string | null;
    code: string | null;
    gift: string;
  }[];
};
type Action = "feedback" | "refer" | "preferences";
type Reply = { from: Action; text: string; bad?: boolean };
export type ClubState = ReturnType<typeof useClub>;

/** Offers, dates and invitations change rarely, so once a minute is enough. Null keeps it switched off. */
export function useClub(c: string | null, first?: Member) {
  const live = useLive<Member>(c, (id) => call("cafe_club", { c: id, action: "read", payload: {} }), { every: 60000, initial: first });
  const [busy, lock] = useState<Action | "">("");
  const [reply, answer] = useState<Reply>();
  async function save(action: Action, payload: object, text: string) {
    if (busy) return;
    lock(action);
    answer(undefined);
    try {
      const saved = await live.act(() => call<Member>("cafe_club", { c, action, payload }));
      live.put(() => saved);
      answer({ from: action, text });
    } catch (failure) {
      // Each of these replaces what was sent before, so sending it again is safe.
      answer({ from: action, bad: true, text: explain(failure, "The connection dropped, so this may not be saved. Send it again.") });
    } finally {
      lock("");
    }
  }
  return { c, live, profile: live.data, busy, reply, answer, save };
}
function Outcome({ club, from }: { club: ClubState; from: Action }) {
  const r = club.reply;
  if (r?.from !== from || !r.text) return null;
  return <Banner status={r.bad ? "error" : "success"} role={r.bad ? "alert" : "status"} title={r.text} />;
}
export function Vouchers({ club }: { club: ClubState }) {
  const offers = club.profile?.offers;
  if (!offers?.length) return null;
  return (
    <PageSection title="Messages and vouchers">
      {offers.map(({ id, ...offer }) => (
        <Voucher key={id} {...offer} />
      ))}
    </PageSection>
  );
}
const FilledStar = (props: LucideProps) => <Star {...props} fill="currentColor" />;
export function Feedback({ club, focus }: { club: ClubState; focus: boolean }) {
  const [stars, rate] = useState(0);
  const [note, write] = useState("");
  useEffect(() => {
    if (focus)
      document.getElementById("feedback")?.scrollIntoView({ block: "center" });
  }, [focus]);
  const review = club.profile?.brand?.review;
  return (
    <VStack id="feedback">
      <PageSection title="How was your visit?">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (club.busy) return;
            void club.save("feedback", { stars, note }, "Feedback saved. Thank you.");
          }}
        >
          <VStack gap={4}>
            <HStack gap={1} role="group" aria-label="Your rating">
              {[1, 2, 3, 4, 5].map((i) => (
                <ToggleButton
                  key={i}
                  isIconOnly
                  size="lg"
                  label={i + (i === 1 ? " star" : " stars")}
                  icon={<Icon icon={stars >= i ? FilledStar : Star} size="lg" color="inherit" />}
                  isPressed={stars === i}
                  onPressedChange={() => rate(i)}
                />
              ))}
            </HStack>
            {stars > 0 && (
              <>
                <TextArea
                  label="Private feedback"
                  description="Shared with the restaurant owner. Sending again today replaces what you sent."
                  value={note}
                  onChange={(value) => write(limit(value, 500))}
                />
                <HStack>
                  <Button type="submit" variant="primary" label="Send feedback" isLoading={club.busy === "feedback"} isDisabled={!!club.busy} />
                </HStack>
              </>
            )}
            <Outcome club={club} from="feedback" />
          </VStack>
        </form>
        {review && <Link href={review} isExternalLink>Write a Google review</Link>}
      </PageSection>
    </VStack>
  );
}
export function Referral({ club, invite }: { club: ClubState; invite?: string }) {
  const p = club.profile;
  const reward = p?.brand?.reward;
  const shown = !!reward;
  useEffect(() => {
    if (invite && shown)
      document.getElementById("referral")?.scrollIntoView({ block: "center" });
  }, [invite, shown]);
  if (!p || !reward) return null;
  return (
    <VStack id="referral">
      <PageSection title="Refer a friend" description={`You both get ${reward} after your friend’s first paid visit.`}>
        {invite && !p.joined && !p.invite && (
          <HStack>
            <Button
              variant="primary"
              label="Accept referral"
              isLoading={club.busy === "refer"}
              isDisabled={!!club.busy}
              onClick={() =>
                void club.save(
                  "refer",
                  { invite },
                  "Referral accepted. You get the reward after your first purchase.",
                )
              }
            />
          </HStack>
        )}
        {invite && !p.joined && p.invite && invite !== p.invite && <Text as="p" color="secondary">A friend’s link works only before your first purchase here.</Text>}
        {p.joined && <Text weight="semibold">Referral accepted</Text>}
        {/* Once it is accepted, an earlier lost reply no longer matters. */}
        {!(p.joined && club.reply?.bad) && <Outcome club={club} from="refer" />}
        {p.invite ? (
          <>
            <Share
              url={
                window.location.origin + "/my?c=" + club.c + "&invite=" + p.invite
              }
            />
            <Text color="secondary">
              {p.friends === 0
                ? "No friends have joined yet."
                : p.friends === 1
                  ? "1 friend joined."
                  : p.friends + " friends joined."}
            </Text>
          </>
        ) : (
          <Text as="p" color="secondary">
            Your invitation link appears here after your first purchase.
          </Text>
        )}
      </PageSection>
    </VStack>
  );
}
const months = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1).padStart(2, "0"),
  label: new Date(2000, i, 1).toLocaleString("en-IN", { month: "long" }),
}));
type Occasion = { month: string; day: string };
const occasion = (value: string | null): Occasion => {
  const [month = "", day = ""] = value?.split("-") ?? [];
  return { month, day };
};
/** The stored form of a date, null when both parts are empty, or undefined when it is not a real date. */
function stored({ month, day }: Occasion) {
  if (!month && !day.trim()) return null;
  const date = wholeNumber(day);
  if (!month || !date || date > new Date(2000, Number(month), 0).getDate())
    return undefined;
  return month + "-" + String(date).padStart(2, "0");
}
export function Preferences({ club, cafe }: { club: ClubState; cafe: string }) {
  if (!club.profile) return null;
  return <PreferencesForm club={club} cafe={cafe} saved={club.profile} />;
}
function PreferencesForm({ club, cafe, saved }: { club: ClubState; cafe: string; saved: Member }) {
  const [sms, setSms] = useState(saved.sms);
  const [whatsapp, setWhatsapp] = useState(saved.whatsapp);
  const [birthday, setBirthday] = useState(() => occasion(saved.birthday));
  const [anniversary, setAnniversary] = useState(() => occasion(saved.anniversary));
  const { keep, passes, status } = useProblems<"birthday" | "anniversary">();
  const dates = [
    ["birthday", "Birthday", birthday, setBirthday],
    ["anniversary", "Anniversary", anniversary, setAnniversary],
  ] as const;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (club.busy) return;
    const next = { birthday: stored(birthday), anniversary: stored(anniversary) };
    const problem = "Enter a day in the month you chose, or clear both the month and the day.";
    if (!passes({
      ...(next.birthday === undefined && { birthday: problem }),
      ...(next.anniversary === undefined && { anniversary: problem }),
    })) {
      club.answer(undefined);
      return;
    }
    void club.save("preferences", { sms, whatsapp, ...next }, "Your preferences are saved.");
  }
  return (
    <PageSection
      title="Offers and dates"
      description={`Optional reminders and promotions from ${cafe} on your registered mobile. Untick and save to unsubscribe at any time. Your points stay the same.`}
    >
      <form onSubmit={submit}>
        <VStack gap={4}>
          <FormLayout>
            <CheckboxInput label="SMS offers" value={sms} onChange={setSms} />
            <CheckboxInput label="WhatsApp offers" value={whatsapp} onChange={setWhatsapp} />
            {dates.map(([key, label, value, set]) => (
              <HStack key={key} gap={3} vAlign="start">
                <Selector
                  label={label + " month"}
                  width="100%"
                  hasClear
                  placeholder="None"
                  options={months}
                  value={value.month || null}
                  onChange={(month) => set({ ...value, month: month ?? "" })}
                />
                <TextInput
                  ref={keep(key)}
                  label={label + " day"}
                  width="100%"
                  inputMode="numeric"
                  autoComplete="off"
                  value={value.day}
                  status={status(key)}
                  statusVariant="detached"
                  onChange={(day) => set({ ...value, day: limit(day, 10) })}
                />
              </HStack>
            ))}
          </FormLayout>
          <Outcome club={club} from="preferences" />
          <HStack>
            <Button type="submit" variant="primary" label="Save preferences" isLoading={club.busy === "preferences"} isDisabled={!!club.busy} />
          </HStack>
        </VStack>
      </form>
    </PageSection>
  );
}
