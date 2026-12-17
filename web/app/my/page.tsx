import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export default function MyPage({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="home" query={searchParams} />;
}
