"use client";

import Link from "next/link";
import { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export type NavLink = { href: string; label: string };

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

type Indicator = { x: number; width: number };
type Mode = "active" | "hover";

/**
 * Lives inside the Link so it can read that link's navigation state. The
 * route still streams as usual; this only acknowledges the click at once.
 */
function PendingMark() {
  const { pending } = useLinkStatus();
  return <span className="link-pending" data-on={pending ? "true" : "false"} aria-hidden="true" />;
}

export function SiteNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const [indicator, setIndicator] = useState<Indicator | null>(null);
  const [mode, setMode] = useState<Mode>("active");
  const [ready, setReady] = useState(false);

  const moveTo = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    setIndicator({ x: el.offsetLeft, width: el.offsetWidth });
  }, []);

  const moveToActive = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const active = nav.querySelector<HTMLElement>('a[aria-current="page"]');
    setMode("active");
    if (active) {
      moveTo(active);
    } else {
      setIndicator(null);
    }
  }, [moveTo]);

  useLayoutEffect(() => {
    moveToActive();
  }, [pathname, moveToActive]);

  useEffect(() => {
    const onResize = () => moveToActive();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [moveToActive]);

  // Enable the transition only after the first position is measured, so the
  // indicator appears in place instead of sliding in from the left on load.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <nav
      ref={navRef}
      className="nav"
      aria-label="Main"
      onMouseLeave={moveToActive}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) moveToActive();
      }}
    >
      <span
        className="nav-indicator"
        aria-hidden="true"
        data-ready={ready && indicator ? "true" : "false"}
        data-mode={mode}
        style={
          indicator
            ? { transform: `translateX(${indicator.x}px)`, width: `${indicator.width}px` }
            : undefined
        }
      />
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={isActive(pathname, link.href) ? "page" : undefined}
          onMouseEnter={(event) => {
            setMode(isActive(pathname, link.href) ? "active" : "hover");
            moveTo(event.currentTarget);
          }}
          onFocus={(event) => {
            setMode(isActive(pathname, link.href) ? "active" : "hover");
            moveTo(event.currentTarget);
          }}
        >
          {link.label}
          <PendingMark />
        </Link>
      ))}
    </nav>
  );
}

export function MobileMenu({ links, signedIn }: { links: NavLink[]; signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // A navigation always ends the menu, even when the link was the current page.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (toggleRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth > 980) setOpen(false);
    };
    // Keep the page behind the menu from scrolling away underneath it.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        className="menu-toggle"
        aria-expanded={open}
        aria-controls="site-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="menu-icon" data-open={open ? "true" : "false"} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </button>
      <div
        id="site-menu"
        ref={panelRef}
        className="mobile-nav"
        data-open={open ? "true" : "false"}
        aria-hidden={open ? undefined : "true"}
      >
        {/* Inline height: the sticky header sets a fixed height on .shell descendants. */}
        <div className="shell" style={{ height: "auto" }}>
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              aria-current={isActive(pathname, link.href) ? "page" : undefined}
            >
              {link.label}
            </Link>
          ))}
          <Link href={signedIn ? "/account" : "/login"} onClick={() => setOpen(false)}>
            {signedIn ? "Your account" : "Sign in with Discord"}
          </Link>
        </div>
      </div>
    </>
  );
}
