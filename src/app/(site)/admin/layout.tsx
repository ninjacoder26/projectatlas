import Link from "next/link";
import { requireStaffPage } from "@/lib/auth/viewer";
import { can, type Permission } from "@/lib/permissions";
import { AdminNav, type AdminLink } from "@/components/admin/admin-nav";

const LINKS: Array<AdminLink & { permission?: Permission }> = [
  { href: "/admin", label: "Overview", icon: "spark" },
  { href: "/admin/dispatch", label: "Atlas Dispatch", icon: "book", permission: "dispatch.publish" },
  { href: "/admin/events", label: "Events", icon: "calendar", permission: "events.manage" },
  { href: "/admin/tournaments", label: "Tournaments", icon: "trophy", permission: "tournaments.manage" },
  { href: "/admin/hackathons", label: "Hackathons", icon: "flag", permission: "hackathons.manage" },
  { href: "/admin/projects", label: "Workshop", icon: "layers", permission: "projects.review" },
  { href: "/admin/resources", label: "Resources", icon: "folder", permission: "resources.manage" },
  { href: "/admin/reports", label: "Reports", icon: "shield", permission: "reports.resolve" },
  { href: "/admin/members", label: "Members & roles", icon: "users", permission: "members.view" },
  { href: "/admin/settings", label: "Settings & Iris", icon: "sliders", permission: "settings.manage" },
  { href: "/admin/audit", label: "Audit log", icon: "list", permission: "audit.view" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireStaffPage();
  const items = LINKS.filter(
    (item) => !item.permission || can(viewer.permissions, item.permission),
  ).map(({ href, label, icon }) => ({ href, label, icon }));

  return (
    <div className="shell admin-shell">
      <aside>
        <AdminNav items={items} />
        <p className="hint" style={{ marginTop: 16 }}>
          Signed in as
          <br />
          <span style={{ color: "var(--text)" }}>
            {viewer.member.global_name || viewer.member.username}
          </span>
        </p>
      </aside>
      <div className="admin-main">
        <div className="admin-crumb">
          <span>
            <Link href="/admin">Atlas One</Link>
            <span className="sep" aria-hidden="true">
              /
            </span>
            Control
          </span>
          <span className="cluster" style={{ gap: 14 }}>
            <Link href="/">View site</Link>
            <Link href="/account">Account</Link>
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}
