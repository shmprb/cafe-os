import { Button } from "@astryxdesign/core/Button";
import { Notice } from "@/components/layout/notice";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <Notice title="This page does not exist" description="The address may be mistyped, or the page may have moved.">
      <Button label="Go to the home page" variant="primary" size="lg" href="/" />
    </Notice>
  );
}
