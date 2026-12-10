import Link from "next/link";
import { Icon } from "@/components/icons";
import { getSettings } from "@/lib/settings";
import { getViewer } from "@/lib/auth/viewer";

/** Reads its own data, so the page shell can stream before it is ready. */
export async function SiteFooterLive() {
  const [settings, viewer] = await Promise.all([getSettings(), getViewer()]);
  return (
    <SiteFooter communityUrl={settings.community_discord_url} signedIn={Boolean(viewer)} />
  );
}

export function SiteFooter({
  communityUrl,
  signedIn = false,
}: {
  communityUrl: string;
  signedIn?: boolean;
}) {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div className="footer-brand">
          <div className="brand">
            <span className="brand-mark">
              <Icon name="logo" size={17} />
            </span>
            Atlas <span>One</span>
          </div>
          <p className="hint" style={{ marginTop: 12, maxWidth: "36ch" }}>
            Events, competitions and projects from the Project Atlas community. Conversation
            happens on Discord.
          </p>
        </div>
        <div className="footer-cols">
          <div className="footer-col">
            <span className="footer-title">Compete</span>
            <Link href="/events">Events</Link>
            <Link href="/compete">Tournaments</Link>
            <Link href="/compete#hackathons">Hackathons</Link>
          </div>
          <div className="footer-col">
            <span className="footer-title">Build</span>
            <Link href="/workshop">Workshop</Link>
            <Link href="/workshop#resources">Resources</Link>
          </div>
          <div className="footer-col">
            <span className="footer-title">Community</span>
            <Link href="/dispatch">Dispatch</Link>
            {communityUrl ? (
              <a href={communityUrl} rel="noreferrer noopener" target="_blank">
                Discord
              </a>
            ) : null}
            <Link href={signedIn ? "/account" : "/login"}>
              {signedIn ? "Your account" : "Sign in"}
            </Link>
          </div>
        </div>
      </div>
      <div className="shell footer-base">
        <span>© Project Atlas</span>
        <span>Built for the Atlas community</span>
      </div>
    </footer>
  );
}
