"use client";

import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";

/**
 * A real link that prefers browser history, so Back returns to the list the
 * reader came from, and falls back to the section URL on a direct visit.
 */
export function BackLink({ href, label }: { href: string; label: string }) {
  const router = useRouter();

  return (
    <a
      className="back-link"
      href={href}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        let externalReferrer = false;
        try {
          externalReferrer =
            Boolean(document.referrer) && new URL(document.referrer).origin !== window.location.origin;
        } catch {
          externalReferrer = false;
        }
        // Client-side navigation keeps the original (often empty) referrer, so
        // history is the better signal. A cross-site referrer is left alone.
        if (!externalReferrer && window.history.length > 1) {
          event.preventDefault();
          router.back();
        }
      }}
    >
      <Icon name="arrow-left" size={14} />
      {label}
    </a>
  );
}
