import { Spinner } from "@astryxdesign/core/Spinner";
import { Page } from "@/components/layout/page";

export default function Loading() {
  return <Page><Spinner label="Loading" /></Page>;
}
