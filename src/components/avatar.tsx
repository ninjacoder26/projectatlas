"use client";

import { useEffect, useState } from "react";
import { avatarUrl, initials } from "@/lib/format";

/**
 * A Discord picture with an initials fallback. The fallback also covers a
 * picture that fails to load: a member who changes their Discord picture keeps
 * the old hash in our row until their next sign-in, and that URL is gone.
 */
export function Avatar({
  discordId,
  hash,
  name,
  size = 32,
  className = "",
}: {
  discordId: string;
  hash: string | null;
  name: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [discordId, hash]);

  const src = avatarUrl(discordId, hash, Math.max(64, size * 3));
  const style = { width: size, height: size };

  if (src && !failed) {
    return (
      // Discord's CDN already returns fixed sizes; next/image adds no value here.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className={`avatar ${className}`}
        style={style}
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <span
      className={`avatar-fallback ${className}`}
      style={{ ...style, fontSize: Math.max(9, Math.round(size * 0.34)) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
