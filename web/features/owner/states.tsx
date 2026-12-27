import type { ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { PageHeader } from "@/components/layout/page";

export function LoadingPage({ title, label }: { title: string; label: string }) {
  return <VStack gap={8}><PageHeader title={title} /><Spinner label={label} /></VStack>;
}

export function FailedPage({ title, children }: { title: string; children: ReactNode }) {
  return <VStack gap={8}><PageHeader title={title} /><Banner status="error" role="alert" title={children} /></VStack>;
}
