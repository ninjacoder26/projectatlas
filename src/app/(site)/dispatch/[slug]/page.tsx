import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAnnouncementBySlug } from "@/lib/dispatch";
import { getViewer } from "@/lib/auth/viewer";
import { formatFullDate, titleCase } from "@/lib/format";
import { Markdown } from "@/lib/markdown";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const announcement = await getAnnouncementBySlug(slug);
  return { title: announcement?.title ?? "Dispatch" };
}

export default async function AnnouncementPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const announcement = await getAnnouncementBySlug(slug);
  if (!announcement) notFound();
  const viewer = await getViewer();
  const canSeeDraft =
    announcement.status === "published" ||
    (viewer && (viewer.roles.includes("owner") || viewer.roles.includes("admin")));
  if (!canSeeDraft) notFound();

  return (
    <div className="shell page">
      <div className="narrow" style={{ margin: "0 auto" }}>
        <Link href="/dispatch" className="meta" style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }}>
          ← Atlas Dispatch
        </Link>
        <div className="eyebrow" style={{ marginTop: 28 }}>
          {titleCase(announcement.category)}
        </div>
        <h1 style={{ marginTop: 12, maxWidth: "26ch" }}>{announcement.title}</h1>
        {announcement.summary ? (
          <p className="dim" style={{ marginTop: 14, fontSize: "1.0625rem", maxWidth: "56ch" }}>
            {announcement.summary}
          </p>
        ) : null}
        <div className="article-meta" style={{ marginTop: 26 }}>
          <span>{announcement.author_name}</span>
          <span>
            {announcement.published_at
              ? formatFullDate(announcement.published_at)
              : "Unpublished draft"}
          </span>
          {announcement.status !== "published" ? <span>{titleCase(announcement.status)}</span> : null}
          {announcement.source === "iris" ? <span>via Discord</span> : null}
        </div>
        <Markdown text={announcement.body} />
        {announcement.discord_message_id ? (
          <p className="hint" style={{ marginTop: 28 }}>
            A copy of this announcement was posted in the Atlas Discord server.
          </p>
        ) : null}
      </div>
    </div>
  );
}
