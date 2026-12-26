import { redirect } from "next/navigation";

export const metadata = { title: "Check your email" };

export default function Page() {
  redirect("/auth/sign-up");
}
