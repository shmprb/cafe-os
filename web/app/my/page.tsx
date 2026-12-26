import { pages } from "@/features/portal/pages";
import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export const metadata = { title: pages.home.title };

export default function MyPage({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="home" query={searchParams} />;
}
