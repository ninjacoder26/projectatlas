"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Small page-wide behaviours that are cheaper as one client island:
 * a scroll progress hairline, the header's compacted state, and
 * scroll-triggered reveals for `.reveal` / `.stagger` blocks.
 */
export function SiteChrome() {
  const pathname = usePathname();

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

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const targets = Array.from(document.querySelectorAll<HTMLElement>(".reveal, .stagger"));
    if (targets.length === 0) return;

    root.classList.add("reveal-ready");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in-view");
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );

    for (const target of targets) {
      const rect = target.getBoundingClientRect();
      // Anything already on screen shows immediately: no flash of hidden content.
      if (rect.top < window.innerHeight && rect.bottom > 0) {
        target.classList.add("in-view");
      } else {
        observer.observe(target);
      }
    }

    return () => {
      observer.disconnect();
      root.classList.remove("reveal-ready");
    };
  }, [pathname]);

  return <div className="scroll-progress" aria-hidden="true" />;
}
