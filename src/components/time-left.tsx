"use client";

import { useEffect, useState } from "react";

type Parts = { days: number; hours: number; minutes: number; past: boolean };

function diff(to: number): Parts {
  const ms = to - Date.now();
  const past = ms <= 0;
  const abs = Math.abs(ms);
  return {
    days: Math.floor(abs / 86_400_000),
    hours: Math.floor((abs % 86_400_000) / 3_600_000),
    minutes: Math.floor((abs % 3_600_000) / 60_000),
    past,
  };
}

function label(parts: Parts): string {
  if (parts.past) return "Started";
  if (parts.days > 0) return `${parts.days}d ${parts.hours}h`;
  if (parts.hours > 0) return `${parts.hours}h ${parts.minutes}m`;
  if (parts.minutes > 0) return `${parts.minutes}m`;
  return "Now";
}

/**
 * Live distance to a date. The server renders a stable dash and the client
 * fills in the value after mount, so hydration stays clean.
 */
export function TimeLeft({
  to,
  prefix,
  className,
}: {
  to: string;
  prefix?: string;
  className?: string;
}) {
  const target = new Date(to).getTime();
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (!Number.isFinite(target)) return;
    const tick = () => setText(label(diff(target)));
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, [target]);

  if (!Number.isFinite(target)) return null;

  return (
    <span className={className ? `time-left ${className}` : "time-left"} title={new Date(target).toISOString()}>
      {prefix ? <span className="time-left-prefix">{prefix}</span> : null}
      <span className="time-left-value" suppressHydrationWarning>
        {text ?? "—"}
      </span>
    </span>
  );
}
