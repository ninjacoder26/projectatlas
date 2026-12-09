"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";

/**
 * Page-wide behaviours that are cheaper as one client island: the scroll
 * progress hairline, the header's compacted state and the back-to-top button.
 *
 * Hover and entrance motion is done in CSS (see play.css), so nothing here
 * touches content that a later segment may still be hydrating.
 */

export function SiteChrome() {
  const [showTop, setShowTop] = useState(false);
  const topRef = useRef<HTMLButtonElement>(null);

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
