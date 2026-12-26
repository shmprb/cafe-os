import { pages } from "@/features/portal/pages";
import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export const metadata = { title: pages.history.title };

export default function MyHistory({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="history" query={searchParams} />;
}
