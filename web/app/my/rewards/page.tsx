import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export default function MyRewards({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="rewards" query={searchParams} />;
}
