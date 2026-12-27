import { Page } from "@/components/layout/page";
import { OwnerScreen } from "@/features/customers/owner-screen";

export const metadata = { title: "Customers" };

export default function CustomerDirectoryPage() {
  return <Page><OwnerScreen view="customers" /></Page>;
}
