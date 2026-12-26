import { pages } from "@/features/portal/pages";
import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export const metadata = { title: pages.rewards.title };

export default function MyRewards({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="rewards" query={searchParams} />;
}
