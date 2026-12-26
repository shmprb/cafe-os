import { Suspense } from "react";
import { VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Page, PageHeader } from "@/components/layout/page";
import { loadWorkspace } from "@/lib/workspace";
import { TransactionHistory } from "@/features/transactions/history";

export const metadata = { title: "Transactions" };

type Query = Promise<{ sale?: string; customer?: string; claim?: string }>;

async function HistoryContent({ query }: { query: Query }) {
  const [workspace, initial] = await Promise.all([loadWorkspace(), query]);
  return <TransactionHistory workspace={workspace} initial={initial} key={JSON.stringify(initial) + workspace.cafe?.id} />;
}

export default function TransactionsPage({ searchParams }: { searchParams: Query }) {
  return <Page><Suspense fallback={<VStack gap={8}><PageHeader title="Transactions" /><Spinner label="Loading transactions" /></VStack>}><HistoryContent query={searchParams} /></Suspense></Page>;
}
