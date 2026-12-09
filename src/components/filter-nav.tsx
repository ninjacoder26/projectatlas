"use client";

import Link from "next/link";
import { useLinkStatus } from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export type FilterLink = { href: string; label: string };

type Box = { left: number; top: number; width: number; height: number };

function PendingMark() {
  const { pending } = useLinkStatus();
  return <span className="link-pending" data-on={pending ? "true" : "false"} aria-hidden="true" />;
}

/**
 * Category filters with the same sliding highlight as the main nav, so
 * switching filters reads as movement instead of a jump.
 */
export function FilterNav({
  links,
  activeHref,
  label,
}: {
  links: FilterLink[];
  activeHref: string;
  label: string;
}) {
  const navRef = useRef<HTMLElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const active = nav.querySelector<HTMLElement>('a[aria-current="page"]');
    setBox(
      active
        ? {
            left: active.offsetLeft,
            top: active.offsetTop,
            width: active.offsetWidth,
            height: active.offsetHeight,
          }
        : null,
    );
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [activeHref, measure]);

  useEffect(() => {
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    // A timeout (not rAF) so the highlight still arms in background tabs.
    const timer = window.setTimeout(() => setReady(true), 30);
    return () => {
      window.removeEventListener("resize", onResize);
      window.clearTimeout(timer);
    };
  }, [measure]);

  return (
    <nav ref={navRef} className="filters" aria-label={label}>
      <span
        className="filter-indicator"
        aria-hidden="true"
        data-ready={ready && box ? "true" : "false"}
        style={
          box
            ? { left: box.left, top: box.top, width: box.width, height: box.height }
            : undefined
        }
      />
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="chip"
          aria-current={link.href === activeHref ? "page" : undefined}
        >
          {link.label}
          <PendingMark />
        </Link>
      ))}
    </nav>
  );
}
