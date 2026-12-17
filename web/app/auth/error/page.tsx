import Link from "next/link";

export const metadata = { title: "Sign-in issue" };

export default function Page() {
  return (
    <div className="stack">
      <header className="auth-heading">
        <h1>Verification unavailable</h1>
        <p>The link may have expired. Sign in again to request a fresh code.</p>
      </header>
      <Link className="button" href="/auth/login">Back to sign in</Link>
    </div>
  );
}
