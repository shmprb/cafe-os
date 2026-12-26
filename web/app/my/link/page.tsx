import { pages } from "@/features/portal/pages";
import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export const metadata = { title: pages.link.title };

export default function MyLink({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="link" query={searchParams} />;
}
