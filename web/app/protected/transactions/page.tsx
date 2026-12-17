import { Suspense } from "react";
import { loadWorkspace } from "@/lib/workspace";
import { TransactionHistory } from "@/features/transactions/history";

type Query = Promise<{ sale?: string; customer?: string; claim?: string }>;

async function HistoryContent({ query }: { query: Query }) {
  const [workspace, initial] = await Promise.all([loadWorkspace(), query]);
  return <TransactionHistory workspace={workspace} initial={initial} key={JSON.stringify(initial) + workspace.cafe?.id} />;
}

export default function TransactionsPage({ searchParams }: { searchParams: Query }) {
  return <Suspense fallback={<p role="status">Loading transactions…</p>}><HistoryContent query={searchParams} /></Suspense>;
}
