import Link from "next/link";
import type { Metadata } from "next";
import { listAnnouncements, ANNOUNCEMENT_CATEGORIES, type AnnouncementCategory } from "@/lib/dispatch";
import { EmptyState, ExploreMore, PageHeader } from "@/components/ui";
import { formatDayMonth, titleCase } from "@/lib/format";
import { FilterNav } from "@/components/filter-nav";

export const metadata: Metadata = { title: "Atlas Dispatch" };

export default async function DispatchPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const params = await searchParams;
  const category = ANNOUNCEMENT_CATEGORIES.includes(params.category as AnnouncementCategory)
    ? (params.category as AnnouncementCategory)
    : null;
  const announcements = await listAnnouncements({ category, limit: 50 });

  return (
    <div className="shell page page-dispatch">
      <PageHeader
        icon="book"
        eyebrow="Dispatch"
        title="Updates from the team"
        description="Release notes, event notices and results. Only published posts appear here."
      />

      <FilterNav
        label="Filter posts by category"
        activeHref={category ? `/dispatch?category=${category}` : "/dispatch"}
        links={[
          { href: "/dispatch", label: "All" },
          ...ANNOUNCEMENT_CATEGORIES.map((item) => ({
            href: `/dispatch?category=${item}`,
            label: titleCase(item),
          })),
        ]}
      />

      {announcements.length === 0 ? (
        <EmptyState
          title={category ? `No ${category} posts yet` : "Nothing published yet"}
          icon="book"
          action={
            <Link className="btn" href="/events">
              Browse events
            </Link>
          }
        >
          Announcements, release notes and results land here.
        </EmptyState>
      ) : (
        <div className="rows">
          {announcements.map((item) => (
            <Link className="row" href={`/dispatch/${item.slug}`} key={item.id}>
              <div className="row-when">
                {item.published_at ? formatDayMonth(item.published_at) : "Draft"}
                <br />
                <span className={`cat cat-${item.category}`}>{titleCase(item.category)}</span>
              </div>
              <div>
                <div className="row-title">
                  {item.pinned ? <span className="pin">Pinned · </span> : null}
                  {item.title}
                </div>
                {item.summary ? <div className="row-sub">{item.summary}</div> : null}
              </div>
              <div className="row-side">{item.author_name}</div>
            </Link>
          ))}
        </div>
      )}

      <ExploreMore current="/dispatch" />
    </div>
  );
}
