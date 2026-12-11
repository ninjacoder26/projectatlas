"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";

/**
 * Page-wide behaviours that are cheaper as one client island: the scroll
 * progress hairline, the header's compacted state and the back-to-top button.
 *
 * Hover and entrance motion is done in CSS (see play.css), so nothing here
 * touches content that a later segment may still be hydrating.
 */

const WARM_ROUTES = ["/events", "/compete", "/workshop", "/dispatch"];

export function SiteChrome() {
  const [showTop, setShowTop] = useState(false);
  const topRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  /**
   * Next prefetches links that are on screen. This adds the two cases it cannot
   * see: the main sections at idle, and any internal link the pointer lands on
   * (a tap on a phone never hovers first).
   */
  useEffect(() => {
    const prefetch = (href: string) => {
      if (!href.startsWith("/") || href.startsWith("//")) return;
      router.prefetch(href);
    };
    // Warm the sections only once the first screen is painted and the browser
    // has nothing else to do, so four background renders never compete with the
    // first paint, the first images or a click. `timeout` keeps the fallback.
    const warm = () => WARM_ROUTES.forEach(prefetch);
    let stopWarm: () => void;
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(warm, { timeout: 2500 });
      stopWarm = () => window.cancelIdleCallback(handle);
    } else {
      const handle = window.setTimeout(warm, 1500);
      stopWarm = () => window.clearTimeout(handle);
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a[href^="/"]');
      if (anchor) prefetch(anchor.getAttribute("href") ?? "");
    };
    document.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => {
      stopWarm();
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [router]);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      const root = document.documentElement;
      const scrollable = root.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      root.style.setProperty("--scroll-progress", progress.toFixed(4));
      root.dataset.scrolled = window.scrollY > 8 ? "true" : "false";
      setShowTop(window.scrollY > 640);
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <>
      <div className="scroll-progress" aria-hidden="true" />
      <button
        ref={topRef}
        type="button"
        className="to-top"
        data-show={showTop ? "true" : "false"}
        aria-label="Back to top"
        title="Back to top"
        tabIndex={showTop ? 0 : -1}
        onClick={() => {
          window.scrollTo({ top: 0, behavior: "smooth" });
          document.getElementById("content")?.focus({ preventScroll: true });
        }}
      >
        <Icon name="arrow-up" size={17} />
      </button>
    </>
  );
}
