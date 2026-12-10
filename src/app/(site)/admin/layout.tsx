import Link from "next/link";
import { requireStaffPage } from "@/lib/auth/viewer";
import { can, type Permission } from "@/lib/permissions";
import { AdminNav, type AdminLink } from "@/components/admin/admin-nav";

const LINKS: Array<AdminLink & { permission?: Permission }> = [
  { href: "/admin", label: "Overview", icon: "spark", group: "Start" },
  {
    href: "/admin/dispatch",
    label: "Atlas Dispatch",
    icon: "book",
    group: "Content",
    permission: "dispatch.publish",
  },
  { href: "/admin/events", label: "Events", icon: "calendar", group: "Content", permission: "events.manage" },
  {
    href: "/admin/tournaments",
    label: "Tournaments",
    icon: "trophy",
    group: "Content",
    permission: "tournaments.manage",
  },
  {
    href: "/admin/hackathons",
    label: "Hackathons",
    icon: "flag",
    group: "Content",
    permission: "hackathons.manage",
  },
  {
    href: "/admin/projects",
    label: "Workshop",
    icon: "layers",
    group: "Content",
    permission: "projects.review",
  },
  {
    href: "/admin/resources",
    label: "Resources",
    icon: "folder",
    group: "Content",
    permission: "resources.manage",
  },
  { href: "/admin/reports", label: "Reports", icon: "shield", group: "Community", permission: "reports.resolve" },
  {
    href: "/admin/members",
    label: "Members & roles",
    icon: "users",
    group: "Community",
    permission: "members.view",
  },
  {
    href: "/admin/settings",
    label: "Settings & Iris",
    icon: "sliders",
    group: "System",
    permission: "settings.manage",
  },
  { href: "/admin/audit", label: "Audit log", icon: "list", group: "System", permission: "audit.view" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireStaffPage();
  const items = LINKS.filter(
    (item) => !item.permission || can(viewer.permissions, item.permission),
  ).map(({ href, label, icon, group }) => ({ href, label, icon, group }));

  return (
    <div className="shell admin-shell">
      <aside>
        <AdminNav items={items} />
        <p className="admin-who">
          <span>Signed in as</span>
          <strong>{viewer.member.global_name || viewer.member.username}</strong>
        </p>
      </aside>
      <div className="admin-main">
        <div className="admin-bar">
          <span className="admin-bar-mark">
            <span aria-hidden="true" />
            Control panel
          </span>
          <span className="admin-bar-actions">
            <Link className="btn btn-sm" href="/">
              View site
            </Link>
            <Link className="btn btn-sm" href="/account">
              Account
            </Link>
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}
