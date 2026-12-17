import { CredentialForm } from "@/components/auth/credential-form";

export const metadata = { title: "Reset password" };

export default function Page() {
  return <CredentialForm mode="recovery" destination="/protected" />;
}
