"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export type AdminLink = { href: string; label: string; icon?: IconName };

export function AdminNav({ items }: { items: AdminLink[] }) {
  const pathname = usePathname();
  return (
    <nav className="admin-nav" aria-label="Administration">
      <div className="eyebrow">Administration</div>
      {items.map((item) => {
        const active =
          item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        return (
          <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}>
            {item.icon ? <Icon name={item.icon} size={15} /> : null}
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
