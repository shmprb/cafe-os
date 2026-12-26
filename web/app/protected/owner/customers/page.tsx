import { OwnerScreen } from "@/features/customers/owner-screen";

export const metadata = { title: "Customers" };

export default function CustomerDirectoryPage() {
  return <OwnerScreen view="customers" />;
}
