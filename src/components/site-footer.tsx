import Link from "next/link";
import { Icon } from "@/components/icons";

export function SiteFooter({ communityUrl }: { communityUrl: string }) {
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
          <p className="hint" style={{ marginTop: 12, maxWidth: "34ch" }}>
            The community platform for Project Atlas. Conversation lives on Discord; everything
            around it lives here.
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
            <Link href="/login">Sign in</Link>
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
