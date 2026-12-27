"use client";
import "./layers.css";
import "./globals.css";
import { Button } from "@astryxdesign/core/Button";
import { Notice } from "@/components/layout/notice";
import { Providers } from "./providers";

/** The last resort, when the frame around every page fails. It has to bring its own document. */
export default function GlobalError() {
  return (
    <html lang="en-IN">
      <body>
        <title>Page did not load · Maître</title>
        <Providers>
          <Notice title="This page did not load" description="Check your internet connection, then load it again.">
            <Button label="Load again" variant="primary" size="lg" onClick={() => location.reload()} />
          </Notice>
        </Providers>
      </body>
    </html>
  );
}
