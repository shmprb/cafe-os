"use client";

import { Suspense } from "react";
import { AppShell } from "@astryxdesign/core/AppShell";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { VStack } from "@astryxdesign/core/Layout";
import { LinkProvider } from "@astryxdesign/core/Link";
import { Section } from "@astryxdesign/core/Section";
import { SideNav, SideNavHeading, SideNavSection } from "@astryxdesign/core/SideNav";
import { ToastViewport } from "@astryxdesign/core/Toast";
import { Brand, Dome } from "@/components/layout/brand";
import { SignOut } from "@/components/layout/sign-out";
import { CurrentNavItems, NavItems, PrivateLink } from "./navigation";
import { MediaTheme } from "@astryxdesign/core/theme";
import frame from "@/components/layout/frame.module.css";

const local = process.env.NEXT_PUBLIC_SUPABASE_URL?.startsWith("http://127.0.0.1:");

/**
 * The same frame shows while access is checked, so the page does not jump.
 * `fill` keeps the frame to the height of the window, for a page whose parts scroll on their own.
 * It leaves the width to each screen's `Page`.
 */
export function FounderShell({ email, phone, fill = false, children }: { email?: string; phone?: boolean; fill?: boolean; children: React.ReactNode }) {
  return (
    <LinkProvider component={PrivateLink}>
      <div className={frame.frame}>
      <AppShell
        height={fill ? "fill" : "auto"}
        mobileNav={{ defaultIsMobile: phone }}
        sideNav={
          <MediaTheme mode="dark"><SideNav
            aria-label="Founder console"
            header={<SideNavHeading icon={<Dome />} heading="Maître" subheading="Founder" headingHref="/admin" />}
            footer={
              <SideNavSection title={local ? "Local demo, fictional records" : "Private to approved founders"} subtitle={email}>
                {email && <SignOut nav />}
              </SideNavSection>
            }
          >
            <SideNavSection title="Console" isHeaderHidden>
              <Suspense fallback={<NavItems />}><CurrentNavItems /></Suspense>
            </SideNavSection>
          </SideNav></MediaTheme>
        }
      >
        {/* At the top, so a saved message never covers the next button in a record. */}
        <ToastViewport position="topEnd">{fill ? children : <Section variant="transparent" padding={6}>{children}</Section>}</ToastViewport>
      </AppShell>
      </div>
    </LinkProvider>
  );
}

/** `denied` is the database refusing this account. Anything else is a failure the founder can retry. */
export function FounderBlocked({ denied }: { denied: boolean }) {
  return (
    <VStack as="main" minHeight="100dvh" hAlign="center" vAlign="center" gap={6} padding={6}>
      <Brand />
      <EmptyState
        headingLevel={1}
        title={denied ? "Founder access required" : "The console did not load"}
        description={denied ? "This account is not an approved founder account, or its access or sign-in has ended. Sign out to use another account." : "Your access could not be checked. Refresh the page to try again."}
        actions={denied ? <SignOut /> : undefined}
      />
    </VStack>
  );
}
