import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export default function MyLink({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="link" query={searchParams} />;
}
