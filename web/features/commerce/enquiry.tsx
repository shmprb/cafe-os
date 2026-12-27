"use client";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { SubmitButton } from "@/components/auth/inputs";
import { useHydrated } from "@/components/auth/use-hydrated";
import { limit } from "@/lib/validation/typed";
import { blank, checkEnquiry, failureAdvice, limits, topics, type Field } from "./enquiry-rules";

export function Enquiry() {
  const [topic, choose] = useState("Invitation");
  const [values, setValues] = useState(blank);
  const [wrong, setWrong] = useState<Partial<Record<Field, string>>>({});
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ status: "success" | "error"; title: string }>();
  const inputs = useRef<Partial<Record<Field, HTMLElement | null>>>({});
  const ready = useHydrated();

  // Keeps what was typed or filled in before the page was ready.
  useLayoutEffect(() => {
    const early = Object.entries(inputs.current).flatMap(([name, box]) => {
      const typed = box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement ? box.value : "";
      return typed ? [[name, limit(typed, limits[name as Field])]] : [];
    });
    if (early.length) queueMicrotask(() => setValues((was) => ({ ...was, ...Object.fromEntries(early) })));
  }, []);

  useEffect(() => {
    // Any link carrying data-topic pre-selects the subject on its way down to the form.
    function pick(event: MouseEvent) {
      const next = (event.target as Element).closest<HTMLElement>("[data-topic]")?.dataset.topic;
      if (!next || !topics.includes(next)) return;
      choose(next);
      setNotice(undefined);
    }
    document.addEventListener("click", pick);
    return () => document.removeEventListener("click", pick);
  }, []);

  function field(name: Field) {
    return {
      value: values[name],
      onChange: (value: string) => {
        setValues((was) => ({ ...was, [name]: limit(value, limits[name]) }));
        setWrong((was) => ({ ...was, [name]: undefined }));
        setNotice(undefined);
      },
      status: wrong[name] ? { type: "error" as const, message: wrong[name] } : undefined,
    };
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const { enquiry, wrong = {} } = checkEnquiry(topic, values);
    setWrong(wrong);
    if (!enquiry) return inputs.current[(Object.keys(blank) as Field[]).find((name) => wrong[name])!]?.focus();
    setSending(true);
    setNotice(undefined);
    const reply = await fetch("/api/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(enquiry),
    }).catch(() => undefined);
    setSending(false);
    if (!reply?.ok) return setNotice({ status: "error", title: failureAdvice(reply?.status) });
    setValues(blank);
    choose("Invitation");
    setNotice({ status: "success", title: "Message saved." });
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
          <TextArea label="Message" rows={4} maxLength={limits.message} ref={(node: HTMLElement | null) => { inputs.current.message = node; }} {...field("message")} />
          <HStack><SubmitButton label={sending ? "Saving…" : "Send message"} ready={ready} busy={sending} /></HStack>
          <div role="status">
            {notice && <Banner {...notice} />}
          </div>
        </FormLayout>
      </form>
    </Card>
  );
}
