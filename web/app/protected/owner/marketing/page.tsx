import { Suspense } from "react";
import { Spinner } from "@astryxdesign/core/Spinner";
import { loadOwner } from "@/features/owner/access";
import { Marketing } from "@/features/marketing/marketing";
export const metadata = { title: "Marketing" };
async function Content() {
  const { cafe } = await loadOwner();
  return <Marketing cafe={cafe.id} name={cafe.name} />;
}
export default function Page() {
  return (
    <Suspense fallback={<Spinner label="Loading marketing" />}>
      <Content />
    </Suspense>
  );
}
