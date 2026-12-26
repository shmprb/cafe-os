"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { LANDING_PLANS } from "./logic";

const topics = ["Invitation", "Demo", ...LANDING_PLANS.map((plan) => plan.name), "Support"];
const blank = { name: "", email: "", cafe_name: "", phone: "", message: "" };
type Field = keyof typeof blank;
const limits: Record<Field, number> = { name: 100, email: 254, cafe_name: 100, phone: 20, message: 600 };

function check(values: typeof blank) {
  const wrong: Partial<Record<Field, string>> = {};
  if (!values.name.trim()) wrong.name = "Enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) wrong.email = "Enter an email address, such as name@example.com.";
  if (values.message.trim().length < 10) wrong.message = "Write at least 10 characters.";
  return wrong;
}

export function Enquiry() {
  const [topic, choose] = useState("Invitation");
  const [values, setValues] = useState(blank);
  const [wrong, setWrong] = useState<Partial<Record<Field, string>>>({});
  const [state, update] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const inputs = useRef<Partial<Record<Field, HTMLElement | null>>>({});

  useEffect(() => {
    // Any link carrying data-topic pre-selects the subject on its way down to the form.
    function pick(event: MouseEvent) {
      const next = (event.target as Element).closest<HTMLElement>("[data-topic]")?.dataset.topic;
      if (!next || !topics.includes(next)) return;
      choose(next);
      update((was) => (was === "sending" ? was : "idle"));
    }
    document.addEventListener("click", pick);
    return () => document.removeEventListener("click", pick);
  }, []);

  function field(name: Field) {
    return {
      value: values[name],
      onChange: (value: string) => {
        setValues((was) => ({ ...was, [name]: value.slice(0, limits[name]) }));
        setWrong((was) => ({ ...was, [name]: undefined }));
        if (state !== "sending") update("idle");
      },
      status: wrong[name] ? { type: "error" as const, message: wrong[name] } : undefined,
    };
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (state === "sending") return;
    const problems = check(values);
    setWrong(problems);
    const first = (Object.keys(blank) as Field[]).find((name) => problems[name]);
    if (first) return inputs.current[first]?.focus();
    update("sending");
    try {
      const response = await fetch("/api/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          name: values.name.trim(),
          email: values.email.trim(),
          topic: topic === "Support" ? "support" : topic === "Demo" ? "demo" : "invitation",
          message: `${topic} — ${values.message.trim()}`,
        }),
      });
      if (!response.ok) throw new Error("Enquiry was not saved");
      setValues(blank);
      choose("Invitation");
      update("sent");
    } catch {
      update("failed");
    }
  }

  return (
    <Card padding={6} maxWidth={640}>
      <form aria-label="Contact the founder" onSubmit={send} noValidate>
        <FormLayout defaultOptionality="required">
          <Selector label="Topic" options={topics} value={topic} onChange={(next) => next && choose(next)} />
          <TextInput label="Your name" autoComplete="name" ref={(node: HTMLElement | null) => { inputs.current.name = node; }} {...field("name")} />
          <TextInput label="Email address" type="email" autoComplete="email" ref={(node: HTMLElement | null) => { inputs.current.email = node; }} {...field("email")} />
          <TextInput label="Restaurant name" isOptional autoComplete="organization" ref={(node: HTMLElement | null) => { inputs.current.cafe_name = node; }} {...field("cafe_name")} />
          <TextInput label="Phone" type="tel" isOptional autoComplete="tel" ref={(node: HTMLElement | null) => { inputs.current.phone = node; }} {...field("phone")} />
          <TextArea label="Message" rows={4} ref={(node: HTMLElement | null) => { inputs.current.message = node; }} {...field("message")} />
          <HStack><Button type="submit" label={state === "sending" ? "Saving…" : "Send message"} variant="primary" size="lg" isLoading={state === "sending"} /></HStack>
          <div role="status">
            {state === "sent" && <Banner status="success" title="Message saved." />}
            {state === "failed" && <Banner status="error" title="Your message was not saved. Check your connection, then send it again." />}
          </div>
        </FormLayout>
      </form>
    </Card>
  );
}
