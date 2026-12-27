import { Button } from "@astryxdesign/core/Button";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { AuthCard } from "@/components/auth/frame";

export const metadata = { title: "Link expired" };

export default function Page() {
  return (
    <AuthCard title="This link does not work any more" description="Email links expire and can be used once. Sign in again to get a new code.">
      <Button label="Go to sign in" variant="primary" size="lg" href="/auth/login" />
      <Text as="p"><Link href="/auth/forgot-password">Reset your password</Link></Text>
    </AuthCard>
  );
}
