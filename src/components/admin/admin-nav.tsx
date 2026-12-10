"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export type AdminLink = { href: string; label: string; icon?: IconName; group?: string };

/** Keeps the rail short by ordering it in the same three buckets every time. */
const GROUP_ORDER = ["Start", "Content", "Community", "System"];

export function AdminNav({ items }: { items: AdminLink[] }) {
  const pathname = usePathname();
  const groups = GROUP_ORDER.map((group) => ({
    group,
    links: items.filter((item) => (item.group ?? "Start") === group),
  })).filter((entry) => entry.links.length > 0);

  return (
    <nav className="admin-nav" aria-label="Administration">
      {groups.map(({ group, links }) => (
        <div className="admin-nav-group" key={group}>
          <div className="eyebrow">{group}</div>
          {links.map((item) => {
            const active =
              item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}>
                {item.icon ? <Icon name={item.icon} size={15} /> : null}
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
