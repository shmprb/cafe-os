import type { Metadata, Viewport } from "next";
import "./layers.css";
import "./globals.css";
import { publicAddress } from "@/lib/site";
import { Providers } from "./providers";

const address = publicAddress();
const share = { url: "/share.jpg", width: 1200, height: 630, alt: "A silver serving dome lifted above a cup of coffee, beside the words: Maître. Loyalty points for your regulars." };

export const metadata: Metadata = {
  applicationName: "Maître",
  title: { default: "Maître", template: "%s · Maître" },
  description: "Loyalty points and table ordering for restaurants.",
  // A preview picture needs a full address, so without one there is no picture rather than a broken link.
  ...(address && { metadataBase: new URL(address) }),
  openGraph: { siteName: "Maître", type: "website", locale: "en_IN", ...(address && { images: [share] }) },
  twitter: { card: "summary_large_image" },
  // Private unless a page says otherwise, so a new screen can never slip into search results.
  robots: { index: false, follow: false },
  // Phones must not turn points, bills and receipt numbers into links.
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

export const viewport: Viewport = { colorScheme: "light", themeColor: "#ffffff" };

// Forms are saved by the page's own script. Until it is ready, a press must not reload the page and wipe what was typed.
// A form that names an address works without scripts and is left alone.
const guard = "addEventListener('submit',function(e){if(!e.target.hasAttribute('action'))e.preventDefault()},true)";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <script dangerouslySetInnerHTML={{ __html: guard }} />
        <noscript><p className="noscript">Maître needs JavaScript to sign you in, take orders and save points. Turn it on in your browser settings, then refresh this page.</p></noscript>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
