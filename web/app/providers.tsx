"use client";
import Link from "next/link";
import { Theme } from "@astryxdesign/core/theme";
import { LayerProvider } from "@astryxdesign/core/Layer";
import { LinkProvider } from "@astryxdesign/core/Link";
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { SignInNotice } from "@/components/auth/sign-in-notice";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Theme theme={neutralTheme} mode="light">
      <InternationalizationProvider locale="en-IN">
        <LinkProvider component={Link}>
          <LayerProvider>{children}<SignInNotice /></LayerProvider>
        </LinkProvider>
      </InternationalizationProvider>
    </Theme>
  );
}
