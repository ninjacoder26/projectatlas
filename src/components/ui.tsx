import Link from "next/link";
import type { ReactNode } from "react";
import { avatarUrl, initials } from "@/lib/format";
import { Icon, type IconName } from "@/components/icons";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  icon,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: IconName;
}) {
  return (
    <div className="page-head">
      <div>
        {eyebrow ? (
          <div className="eyebrow">
            {icon ? <Icon name={icon} size={13} /> : null}
            {eyebrow}
          </div>
        ) : null}
        <h1 style={eyebrow ? { marginTop: 10 } : undefined}>{title}</h1>
        {description ? <div className="lede">{description}</div> : null}
      </div>
      {actions ? <div className="head-actions">{actions}</div> : null}
    </div>
  );
}

export function Section({
  title,
  href,
  linkLabel = "All",
  children,
  id,
  className,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  children: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <section className={className ? `section ${className}` : "section"} id={id}>
      <div className="section-head">
        <h2>{title}</h2>
        {href ? (
          <Link className="more" href={href}>
            {linkLabel}
            <Icon name="arrow-right" size={13} />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function Notice({ notice, error }: { notice?: string; error?: string }) {
  if (error) {
    return (
      <div className="notice notice-error" role="alert">
        <span>{error}</span>
      </div>
    );
  }
  if (notice) {
    return (
      <div className="notice" role="status">
        <span>{notice}</span>
      </div>
    );
  }
  return null;
}

export function EmptyState({
  title,
  children,
  action,
  icon = "spark",
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  icon?: IconName;
}) {
  return (
    <div className="empty empty-rich">
      <span className="empty-icon" aria-hidden="true">
        <Icon name={icon} size={18} />
      </span>
      <div className="empty-copy">
        <strong>{title}</strong>
        {children ? <div className="empty-text">{children}</div> : null}
        {action ? <div className="empty-actions">{action}</div> : null}
      </div>
    </div>
  );
}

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
  const src = avatarUrl(discordId, hash, Math.max(64, size * 3));
  const style = { width: size, height: size };
  if (src) {
    return (
      // Discord's CDN returns a fixed set of sizes; uploading through next/image
      // is unnecessary here and complicates deployment.
      <img
        className={`avatar ${className}`}
        style={style}
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <span
      className={`avatar-fallback ${className}`}
      style={{
        ...style,
        fontSize: Math.max(9, Math.round(size * 0.34)),
      }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

export function Person({
  discordId,
  hash,
  name,
  size = 28,
  muted = false,
}: {
  discordId: string;
  hash: string | null;
  name: string;
  size?: number;
  muted?: boolean;
}) {
  return (
    <span className="person">
      <Avatar discordId={discordId} hash={hash} name={name} size={size} />
      <span style={{ color: muted ? "var(--text-muted)" : "var(--text)" }}>{name}</span>
    </span>
  );
}

export function StatusText({
  tone = "default",
  children,
}: {
  tone?: "default" | "open" | "closed" | "live";
  children: ReactNode;
}) {
  const toneClass =
    tone === "open"
      ? "status-open"
      : tone === "closed"
        ? "status-closed"
        : tone === "live"
          ? "status-live"
          : "";
  return <span className={`status ${toneClass}`}>{children}</span>;
}

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </label>
  );
}

export function StatLine({ items }: { items: Array<{ label: string; value: number | string }> }) {
  return (
    <div className="stats">
      {items.map((item) => (
        <div key={item.label}>
          <div className="stat-value">{item.value}</div>
          <div className="stat-label">{item.label}</div>
        </div>
      ))}
    </div>
  );
}

export function ActionLink({
  href,
  children,
  variant = "secondary",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
}) {
  return (
    <Link href={href} className={variant === "primary" ? "btn btn-primary" : "btn"}>
      {children}
    </Link>
  );
}

export function DefinitionList({ items }: { items: Array<{ term: string; value: ReactNode }> }) {
  return (
    <dl className="kv">
      {items.map((item) => (
        <div key={item.term} style={{ display: "contents" }}>
          <dt>{item.term}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
