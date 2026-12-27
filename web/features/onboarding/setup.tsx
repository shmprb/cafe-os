"use client";

import { useState, type FormEvent } from "react";
import { flushSync, preload } from "react-dom";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ApiError, call, callOnce, meaningOf, type Workspace } from "@/lib/api";
import { createAdd } from "@/lib/live";
import { cleanCode } from "@/lib/validation/typed";
import { AuthCard } from "@/components/auth/frame";
import { SubmitButton } from "@/components/auth/inputs";
import { FinishStage, openDome } from "@/components/auth/stage";
import { Steps } from "@/components/auth/steps";
import { passes, useField } from "@/components/auth/use-field";
import { useHydrated } from "@/components/auth/use-hydrated";
import { ReceiptMode } from "@/features/owner/receipt-mode";
import { report } from "@/features/owner/manage";
import { RewardFields, rewardParams, rewardProblems, type RewardProblems } from "@/features/rewards/reward-fields";
import { invitationFailureMessage } from "@/components/auth/policy";

const stepNames = ["Restaurant", "Points", "First reward", "Go live"];

export function Setup({ initial, kind }: { initial: Workspace; kind?: string }) {
  const hydrated = useHydrated();
  const inviteKind = kind === "staff" || kind === "owner" ? kind : undefined;
  const [cafe, setCafe] = useState(initial.cafe?.id);
  const name = useField(100);
  const outlet = useField(100);
  const inviteCode = useField(200, cleanCode);
  const [otherCode, setOtherCode] = useState(false);
  const [rate, setRate] = useState(10);
  const [rewardWrong, setRewardWrong] = useState<RewardProblems>({});
  const [rateRefused, setRateRefused] = useState(false);
  const [step, setStep] = useState(initial.cafe ? initial.rewards.some((reward) => reward.active) ? 3 : 2 : 0);
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reward] = useState(() => createAdd());
  const owner = Boolean(cafe) || inviteKind === "owner";
  const staff = !cafe && inviteKind === "staff";
  const choice = !owner && !staff;

  function savedInvitation() {
    try {
      const saved = JSON.parse(sessionStorage.getItem("cafe-os:invite") ?? "null");
      if (saved?.kind === inviteKind && saved?.email === initial.email &&
          typeof saved?.code === "string" && /^[0-9a-f]{64}$/.test(saved.code)) return saved.code as string;
    } catch {
      // A fresh code can be entered when the saved invitation is unavailable.
    }
    return "";
  }

  function typedInvitation() {
    return inviteCode.value.trim().toLowerCase();
  }

  function invite(manual = "") {
    const code = manual || savedInvitation();
    if (!code || !/^[0-9a-f]{64}$/.test(code)) throw new Error("Paste the 64-character invitation code.");
    sessionStorage.setItem("cafe-os:invite", JSON.stringify({ code, email: initial.email, kind: inviteKind }));
    return code;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || busy) return;
    const form = new FormData(event.currentTarget);
    if (staff || step === 0) {
      const code = typedInvitation() || savedInvitation();
      const wrongCode = !/^[0-9a-f]{64}$/.test(code) && "Paste the 64-character invitation code.";
      if (wrongCode) flushSync(() => setOtherCode(true)); // The field has to be open to take focus.
      const length = (text: string) => text.trim().length < 2 && "Enter at least 2 characters.";
      if (!passes([inviteCode, wrongCode], [name, owner && length(name.value)], [outlet, owner && length(outlet.value)])) return;
    }
    if (owner && step === 1 && rateRefused) return;
    if (owner && step === 2 && !report(event.currentTarget, rewardProblems(form), setRewardWrong)) return;
    setBusy(true);
    if (staff || step === 3) preload(openDome, { as: "image" });
    setError("");
    try {
      if (staff) {
        await callOnce<string>("cafe_accept_invite", { p_code: invite(typedInvitation()) });
        sessionStorage.removeItem("cafe-os:invite");
        setFinished(true);
        window.location.replace("/protected");
        return;
      }

      if (step === 0) {
        invite(typedInvitation());
        setStep(1);
      } else if (step === 1) {
        const id = await callOnce<string>("cafe_open_workspace", {
          code: invite(), cafe_name: name.value.trim(), outlet_name: outlet.value.trim(),
          mode: form.get("mode"), rate,
        });
        sessionStorage.removeItem("cafe-os:invite");
        setCafe(id);
        setStep(2);
      } else if (step === 2 && cafe) {
        await reward.save(rewardParams(cafe, form), (first, req) => callOnce<string>("cafe_reward", { ...first, req }),
          (target, params) => call<string>("cafe_reward", { ...params, target }));
        setStep(3);
      } else if (cafe) {
        await callOnce<string>("cafe_reward", { c: cafe, op: "activate" });
        setFinished(true);
        window.location.replace("/protected/owner");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "This step was not saved. Try again.";
      if (meaningOf(err) === "two_step") window.location.replace("/auth/mfa?next=" + encodeURIComponent("/onboarding?kind=owner"));
      else if (err instanceof ApiError && err.meaning === "unknown") setError("No reply came back, so this step may already be saved. Press the button again. It will not be done twice.");
      else setError(invitationFailureMessage(message));
    } finally {
      setBusy(false);
    }
  }

  if (finished) {
    return <AuthCard title={staff ? "You have joined the team" : "Loyalty is active"} description={staff ? "Opening your workspace…" : "Opening your overview…"} before={<FinishStage />} />;
  }

  if (initial.cafe?.role === "staff") {
    return <AuthCard title={`${initial.cafe.name} is not live yet`} description="Your staff access is ready. The owner still has to finish setting up loyalty. Ask them when checkout will open." />;
  }

  if (choice) {
    return (
      <AuthCard title="Choose how you will use Maître">
        <List hasDividers edge="outset">
          {([
            ["/onboarding?kind=owner", "Set up a restaurant", "You need an owner invitation."],
            ["/onboarding?kind=staff", "Join a restaurant’s team", "You need a staff invitation."],
            ["/my/link", "Link your points", "For customers who collect points at a restaurant."],
          ] as const).map(([href, label, description]) => (
            <ListItem key={href} href={href} label={<Text weight="semibold">{label}</Text>} description={<Text color="secondary">{description}</Text>} endContent={<Icon icon="chevronRight" size="sm" color="secondary" />} />
          ))}
        </List>
      </AuthCard>
    );
  }

  const gated = owner && initial.aal !== "aal2";
  const invitationField = (
    <TextInput id={inviteCode.id} label="Invitation code" htmlName="invite" isRequired autoComplete="off" autoCapitalize="none" hasSpellCheck={false} value={inviteCode.value} onChange={inviteCode.change} status={inviteCode.status} />
  );
  const title = staff ? "Join the team" : gated ? "Protect your owner account" : ["Name your restaurant", "Set how points are earned", "Add your first reward", "Ready to go live"][step];
  const description = staff
    ? "Your invitation connects you to the restaurant and the outlet the owner chose."
    : gated
      ? "Owners confirm a code from an authenticator app before they open a workspace. If you have not set one up yet, you do it next."
      : [
        "Start with one outlet. You can add more later.",
        "Receipt numbering must match your POS, so that no receipt is counted twice.",
        "Customers claim it with their points. You can add more rewards later.",
        "Once you activate loyalty, your team can record points at checkout.",
      ][step];

  return (
    <AuthCard title={title} description={description} before={owner && <Steps label="Workspace setup progress" names={stepNames} now={step} />}>
      {gated ? (
        <Button label="Continue to two-step verification" variant="primary" size="lg" href="/auth/mfa?next=%2Fonboarding%3Fkind%3Downer" />
      ) : (
        <form method="post" noValidate onSubmit={submit}>
          <FormLayout defaultOptionality="required">
            {(staff || step === 0) && (hydrated && savedInvitation() ? (
              <Collapsible trigger="Use a different invitation code" isOpen={otherCode} onOpenChange={setOtherCode}>{invitationField}</Collapsible>
            ) : invitationField)}
            {owner && step === 0 && (
              <>
                <TextInput id={name.id} label="Restaurant name" htmlName="cafe_name" isRequired autoComplete="organization" value={name.value} onChange={name.change} status={name.status} />
                <TextInput id={outlet.id} label="First outlet name" htmlName="outlet_name" isRequired autoComplete="off" value={outlet.value} onChange={outlet.change} status={outlet.status} />
              </>
            )}
            {owner && step === 1 && (
              <>
                <ReceiptMode />
                <NumberInput
                  label="Points per ₹100 before GST" description="Points earned today can be used from tomorrow." isRequired isIntegerOnly min={0} max={30} step={1} isWheelEnabled={false}
                  value={rate} onChange={setRate} onEntryErrorChange={(problem) => setRateRefused(Boolean(problem))}
                />
              </>
            )}
            {owner && step === 2 && <><RewardFields problems={rewardWrong} /><Text as="p" color="secondary">Customers can use one reward per POS receipt.</Text></>}
            {owner && step === 3 && (
              <List hasDividers edge="flush">
                {["Restaurant and first outlet", "Receipt numbering and points rate", "First reward"].map((line) => <ListItem key={line} label={line} endContent={<Badge variant="success" label="Saved" />} />)}
              </List>
            )}
            {error && <Banner status="error" role="alert" title={error} />}
            <HStack gap={2}>
              <SubmitButton label={staff ? "Accept invitation" : ["Continue", "Save workspace", "Save reward", "Activate loyalty"][step]} ready={hydrated} busy={busy} />
              {step === 1 && owner && <Button label="Back" size="lg" isDisabled={busy} onClick={() => { setError(""); setStep(0); }} />}
            </HStack>
          </FormLayout>
        </form>
      )}
      {!cafe && <Text as="p"><Link href="/onboarding">Back to options</Link></Text>}
    </AuthCard>
  );
}
