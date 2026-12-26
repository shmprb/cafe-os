import type { MetadataRoute } from "next";
import { listedAddress } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const address = listedAddress();
  return address ? [{ url: address }] : [];
}
