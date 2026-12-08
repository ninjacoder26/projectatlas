import Link from "next/link";
import { getViewer } from "@/lib/auth/viewer";
import { unreadNotificationCount } from "@/lib/notifications";
import { displayName } from "@/lib/format";
import { Avatar } from "@/components/ui";
import { Icon } from "@/components/icons";
import { MobileMenu, SiteNav, type NavLink } from "@/components/site-nav";

export const LINKS: NavLink[] = [
  { href: "/dispatch", label: "Dispatch" },
  { href: "/events", label: "Events" },
  { href: "/compete", label: "Compete" },
  { href: "/workshop", label: "Workshop" },
];

export async function SiteHeader() {
  const viewer = await getViewer();
  const unread = viewer ? await unreadNotificationCount(viewer.member.discord_id) : 0;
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
        <div className="header-side">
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
                aria-label={
                  unread > 0
                    ? `Your account and notifications, ${unread} unread`
                    : "Your account and notifications"
                }
                style={{ border: "none" }}
              >
                <Avatar
                  discordId={viewer.member.discord_id}
                  hash={viewer.member.avatar_hash}
                  name={displayName(viewer.member)}
                  size={28}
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
        </div>
      </div>
    </header>
  );
}
