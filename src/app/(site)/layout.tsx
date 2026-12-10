import { Suspense } from "react";
import { SiteHeader, SiteHeaderFallback } from "@/components/site-header";
import { SiteFooter, SiteFooterLive } from "@/components/site-footer";
import { SiteChrome } from "@/components/site-chrome";

/**
 * Nothing here is awaited. The shell and the page segment go out first, and
 * the header and footer stream in when the session is ready. Each page still
 * renders on the server; only user-specific parts arrive a moment later.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site-frame">
      <SiteChrome />
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <Suspense fallback={<SiteHeaderFallback />}>
        <SiteHeader />
      </Suspense>
      <main className="site-main" id="content" tabIndex={-1}>
        {children}
      </main>
      <Suspense fallback={<SiteFooter communityUrl="" />}>
        <SiteFooterLive />
      </Suspense>
    </div>
  );
}
