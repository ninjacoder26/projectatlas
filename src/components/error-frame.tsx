import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";

const DESTINATIONS = [
  { href: "/dispatch", name: "Dispatch", desc: "Updates from the team" },
  { href: "/events", name: "Events", desc: "Game nights and meetups" },
  { href: "/compete", name: "Compete", desc: "Brackets and hackathons" },
  { href: "/workshop", name: "Workshop", desc: "Projects from members" },
];

/**
 * Shared frame for 404/500 pages. Static markup only: an error page must
 * render when the database or session layer is unavailable.
 */
export function ErrorFrame({
  code,
  label,
  title,
  text,
  actions,
  note,
}: {
  code: string;
  label: string;
  title: string;
  text: string;
  actions: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="error-shell">
      <header className="error-top">
        <div className="shell">
          <Link href="/" className="brand" aria-label="Atlas One home">
            <span className="brand-mark">
              <Icon name="logo" size={16} />
            </span>
            Atlas <span>One</span>
          </Link>
          <nav aria-label="Main">
            <Link href="/dispatch">Dispatch</Link>
            <Link href="/events">Events</Link>
            <Link href="/compete">Compete</Link>
            <Link href="/workshop">Workshop</Link>
          </nav>
        </div>
      </header>

      <main className="error-body" id="content">
        <div>
          <p className="error-status">
            <strong>{code}</strong>
            {label}
          </p>
          <h1 className="error-title">{title}</h1>
          <p className="error-text">{text}</p>
          <div className="error-actions">{actions}</div>
          {note ? <p className="error-note">{note}</p> : null}
        </div>

        <aside className="error-index" aria-label="Places to look instead">
          <div className="error-index-head">Go somewhere useful</div>
          {DESTINATIONS.map((item) => (
            <Link href={item.href} key={item.href}>
              <span className="name">{item.name}</span>
              <span className="desc">{item.desc}</span>
            </Link>
          ))}
        </aside>
      </main>

      <footer className="error-foot">
        <div className="shell">
          <span>© Project Atlas</span>
          <span>Atlas One · community platform</span>
        </div>
      </footer>
    </div>
  );
}
