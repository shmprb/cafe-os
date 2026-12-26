import Link from "next/link";
import { Brand } from "@/components/layout/brand";
import "@fontsource-variable/inter";
import "@fontsource/bubblegum-sans/latin-400.css";
import "./auth.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-frame">
      <header className="auth-brand"><Link href="/"><Brand /></Link></header>
      <main className="auth-main">{children}</main>
    </div>
  );
}
