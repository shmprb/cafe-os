import type { Metadata } from "next";
import { listing, structuredData } from "@/features/commerce/listing";
import { Storefront } from "@/features/commerce/store";
import { listedAddress } from "@/lib/site";

const address = listedAddress();

export const metadata: Metadata = {
  title: { absolute: listing.title },
  description: listing.description,
  ...(address && { alternates: { canonical: "/" }, robots: { index: true, follow: true, "max-image-preview": "large" } }),
};

export default function Home() {
  return (
    <>
      {address && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(address)).replace(/</g, "\\u003c") }} />}
      <Storefront />
    </>
  );
}
