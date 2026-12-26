import { Page } from "@/components/layout/page";
import { OwnerScreen } from "@/features/customers/owner-screen";

export const metadata = { title: "Activity" };

export default function ActivityPage() {
  return <Page><OwnerScreen view="activity" /></Page>;
}
