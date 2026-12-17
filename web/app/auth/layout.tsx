import Link from "next/link";
import { Brand } from "@/components/layout/brand";
import { CoffeeArt } from "@/components/layout/coffee-art";
import "./auth.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-frame">
      <section className="auth-side">
        <header className="auth-brand"><Link href="/"><Brand /></Link></header>
        <main className="auth-main">{children}</main>
        <footer className="auth-footer">Café loyalty, made simple.</footer>
      </section>
      <aside className="auth-art">
        <div className="auth-art-copy">
          <p>Loyalty for independent cafés</p>
          <h2>Good coffee.<br />Great regulars.</h2>
        </div>
        <CoffeeArt />
      </aside>
    </div>
  );
}
