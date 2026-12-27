import type { MetadataRoute } from "next";
import { listedAddress } from "@/lib/site";

// Crawlers may open every page, because that is how they see its "noindex". Only the sitemap names pages to list.
export default function robots(): MetadataRoute.Robots {
  const address = listedAddress();
  return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, ...(address && { sitemap: address + "/sitemap.xml" }) };
}
