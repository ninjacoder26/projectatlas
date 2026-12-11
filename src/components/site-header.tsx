import Link from "next/link";
import type { ReactNode } from "react";
import { getViewer } from "@/lib/auth/viewer";
import { displayName } from "@/lib/format";
import { Avatar } from "@/components/ui";
import { Icon } from "@/components/icons";
import { MobileMenu, SiteNav, type NavLink } from "@/components/site-nav";

export const LINKS: NavLink[] = [
  { href: "/dispatch", label: "Dispatch", tone: "dispatch", icon: "book" },
  { href: "/events", label: "Events", tone: "events", icon: "calendar" },
  { href: "/compete", label: "Compete", tone: "compete", icon: "trophy" },
  { href: "/workshop", label: "Workshop", tone: "workshop", icon: "layers" },
];

/** The parts that never depend on who is signed in. */
function HeaderFrame({ side }: { side: ReactNode }) {
  return (
    <header className="site-header">
      <div className="shell">
        <Link href="/" className="brand" aria-label="Atlas One home">
          <span className="brand-mark">
            <Icon name="logo" size={17} />
          </span>
          Atlas <span>One</span>
        </Link>
        <SiteNav links={LINKS} />
        <div className="header-side">{side}</div>
      </div>
    </header>
  );
}

/**
 * Shown while the viewer is read, so the page shell is never held back by the
 * session and notification queries. Same height, so nothing moves on swap.
 */
export function SiteHeaderFallback() {
  return (
    <HeaderFrame
      side={
        <>
          <span className="header-account-placeholder" aria-hidden="true" />
          <MobileMenu links={LINKS} signedIn={false} />
        </>
      }
    />
  );
}

export async function SiteHeader() {
  const viewer = await getViewer();
  // The session query already counts unread notifications.
  const unread = viewer?.unread ?? 0;
  return (
    <HeaderFrame
      side={
        <>
          {viewer ? (
            <>
              {viewer.isStaff ? (
                <Link href="/admin" className="header-link header-link-hide">
                  Admin
                </Link>
              ) : null}
              <Link
                href="/account"
                className="icon-button"
                title="Your account and notifications"
                aria-label={
                  unread > 0
                    ? `Your account and notifications, ${unread} unread`
                    : "Your account and notifications"
                }
              >
                <Avatar
                  discordId={viewer.member.discord_id}
                  hash={viewer.member.avatar_hash}
                  name={displayName(viewer.member)}
                  size={32}
                />
                {unread > 0 ? <span className="dot">{unread > 9 ? "9+" : unread}</span> : null}
              </Link>
            </>
          ) : (
            <Link className="header-link" href="/login">
              Sign in
            </Link>
          )}
          <MobileMenu links={LINKS} signedIn={Boolean(viewer)} />
        </>
      }
    />
  );
}
