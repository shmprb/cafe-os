import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export default function MyHistory({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="history" query={searchParams} />;
}
