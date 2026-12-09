import Link from "next/link";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { listAnnouncements, ANNOUNCEMENT_CATEGORIES } from "@/lib/dispatch";
import { createAnnouncementAction } from "@/lib/actions/admin/content";
import { SubmitButton } from "@/components/submit-button";
import { Notice, PageHeader } from "@/components/ui";
import { formatDate, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Dispatch · Admin" };

export default async function AdminDispatchPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("dispatch.publish");
  const messages = await searchParams;
  const announcements = await listAnnouncements({ includeUnpublished: true, limit: 50 });

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Atlas Dispatch</h1>
          <p>
            Official announcements. Publishing here notifies members and asks Iris to mirror the
            post to Discord once.
          </p>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <div className="admin-grid">
        <section>
          <div className="section-head">
            <h2>Announcements</h2>
            <span className="more">{announcements.length}</span>
          </div>
          {announcements.length === 0 ? (
            <p className="hint">Nothing published yet.</p>
          ) : (
            <div className="rows" style={{ borderTop: 0 }}>
              {announcements.map((announcement) => (
                <div className="row-plain" key={announcement.id}>
                  <span style={{ minWidth: 0 }}>
                    <Link href={`/admin/dispatch/${announcement.id}`}>{announcement.title}</Link>
                    <br />
                    <span className="hint">
                      {titleCase(announcement.category)} ·{" "}
                      {announcement.published_at ? formatDate(announcement.published_at) : "Draft"} ·{" "}
                      {titleCase(announcement.status)}
                      {announcement.source === "iris" ? " · from Discord" : ""}
                    </span>
                  </span>
                  <Link className="row-action" href={`/admin/dispatch/${announcement.id}`}>
                    Edit
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="section-head">
            <h2>New announcement</h2>
          </div>
          <form action={createAnnouncementAction} className="form">
            <label className="field">
              <span>Title</span>
              <input className="input" name="title" maxLength={140} required />
            </label>
            <label className="field">
              <span>Summary</span>
              <input className="input" name="summary" maxLength={300} placeholder="Shown in lists and Discord" />
            </label>
            <label className="field">
              <span>Body</span>
              <textarea className="textarea textarea-tall" name="body" required />
              <span className="hint">Markdown: **bold**, lists, [links](https://example.com).</span>
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Category</span>
                <select className="select" name="category" defaultValue="platform">
                  {ANNOUNCEMENT_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {titleCase(category)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Status</span>
                <select className="select" name="status" defaultValue="draft">
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </label>
            </div>
            <label className="check">
              <input type="checkbox" name="pinned" />
              <span>Pin above other announcements</span>
            </label>
            <div className="form-foot">
              <SubmitButton pendingLabel="Saving…">Save announcement</SubmitButton>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
