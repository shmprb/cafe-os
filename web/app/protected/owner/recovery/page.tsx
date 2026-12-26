import { Page } from "@/components/layout/page";
import { OwnerScreen } from "@/features/customers/owner-screen";

export const metadata = { title: "Recovery" };

export default function RecoveryPage() {
  return <Page width="record"><OwnerScreen view="recovery" /></Page>;
}
