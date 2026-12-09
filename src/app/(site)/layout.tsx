import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SiteChrome } from "@/components/site-chrome";
import { getSettings } from "@/lib/settings";
import { getViewer } from "@/lib/auth/viewer";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [settings, viewer] = await Promise.all([getSettings(), getViewer()]);
  return (
    <div className="site-frame">
      <SiteChrome />
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <SiteHeader />
      <main className="site-main" id="content" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter communityUrl={settings.community_discord_url} signedIn={Boolean(viewer)} />
    </div>
  );
}
