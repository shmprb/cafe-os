import { Suspense } from "react";
import { CustomerFrame } from "@/features/portal/frame";
import { Restaurants } from "@/features/portal/screen";

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return <CustomerFrame controls={<Suspense fallback={null}><Restaurants /></Suspense>}>{children}</CustomerFrame>;
}
