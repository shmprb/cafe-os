import { pages } from "@/features/portal/pages";
import { PortalScreen, type PortalQuery } from "@/features/portal/screen";

export const metadata = { title: pages.account.title };

export default function MyAccount({ searchParams }: { searchParams: PortalQuery }) {
  return <PortalScreen view="account" query={searchParams} />;
}
