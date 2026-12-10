import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAnnouncementBySlug } from "@/lib/dispatch";
import { getViewer } from "@/lib/auth/viewer";
import { formatFullDate, titleCase } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { BackLink } from "@/components/back-link";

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
  const [announcement, viewer] = await Promise.all([
    getAnnouncementBySlug(slug),
    getViewer(),
  ]);
  if (!announcement) notFound();
  const canSeeDraft =
    announcement.status === "published" ||
    (viewer && (viewer.roles.includes("owner") || viewer.roles.includes("admin")));
  if (!canSeeDraft) notFound();

  return (
    <div className="shell page page-dispatch">
      <div className="narrow" style={{ margin: "0 auto" }}>
        <BackLink href="/dispatch" label="Atlas Dispatch" />
        <article className="sheet">
        <header className="article-head">
          <div className="eyebrow">Dispatch · {titleCase(announcement.category)}</div>
          <h1 className="article-title">{announcement.title}</h1>
          {announcement.summary ? (
            <p className="article-lede">{announcement.summary}</p>
          ) : null}
          <div className="article-byline">
            <span>By {announcement.author_name}</span>
            <span>
              {announcement.published_at
                ? formatFullDate(announcement.published_at)
                : "Unpublished draft"}
            </span>
            {announcement.status !== "published" ? (
              <span>{titleCase(announcement.status)}</span>
            ) : null}
            {announcement.source === "iris" ? <span>via Discord</span> : null}
          </div>
        </header>
        <Markdown text={announcement.body} />
        {announcement.discord_message_id ? (
          <p className="hint" style={{ marginTop: 28 }}>
            A copy of this announcement was posted in the Atlas Discord server.
          </p>
        ) : null}
        </article>
      </div>
    </div>
  );
}
