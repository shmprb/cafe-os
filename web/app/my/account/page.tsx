import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export default function MyAccount({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="account" query={searchParams} />;
}
