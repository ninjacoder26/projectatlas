"use client";

import { useEffect } from "react";

/**
 * Page-wide behaviours that are cheaper as one client island: the scroll
 * progress hairline and the header's compacted state.
 *
 * Scroll reveals are done in CSS (see theme.css), so nothing here touches
 * content that a later segment may still be hydrating.
 */
export function SiteChrome() {
  useEffect(() => {
    let frame = 0;
    const update = () => {
      const root = document.documentElement;
      const scrollable = root.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      root.style.setProperty("--scroll-progress", progress.toFixed(4));
      root.dataset.scrolled = window.scrollY > 8 ? "true" : "false";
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

  return <div className="scroll-progress" aria-hidden="true" />;
}
