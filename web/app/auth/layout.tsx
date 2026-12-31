import { AuthFrame } from "@/components/auth/frame";
import { Suspense } from "react";
import { connection } from "next/server";
import { customerSite } from "@/lib/site";

async function SiteFrame({ children }: { children: React.ReactNode }) {
  await connection();
  return <AuthFrame customer={customerSite()}>{children}</AuthFrame>;
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <Suspense><SiteFrame>{children}</SiteFrame></Suspense>;
}
