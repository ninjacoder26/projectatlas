import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { getAnnouncementById, ANNOUNCEMENT_CATEGORIES } from "@/lib/dispatch";
import {
  archiveAnnouncementAction,
  publishAnnouncementAction,
  updateAnnouncementAction,
} from "@/lib/actions/admin/content";
import { SubmitButton } from "@/components/submit-button";
import { Notice } from "@/components/ui";
import { BackLink } from "@/components/back-link";
import { formatFullDate, titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Edit announcement" };

export default async function AdminAnnouncementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("dispatch.publish");
  const [{ id }, messages] = await Promise.all([params, searchParams]);
  const announcement = await getAnnouncementById(id);
  if (!announcement) notFound();

  return (
    <div>
      <BackLink href="/admin/dispatch" label="Atlas Dispatch" />
      <div className="admin-head" style={{ marginTop: 10 }}>
        <div>
          <h1>{announcement.title}</h1>
          <p>
            {titleCase(announcement.status)} · {titleCase(announcement.category)} ·{" "}
            {announcement.published_at
              ? `published ${formatFullDate(announcement.published_at)}`
              : "not published"}
            {announcement.discord_message_id ? " · mirrored to Discord" : ""}
          </p>
        </div>
        <div className="head-actions">
          <Link className="btn btn-sm" href={`/dispatch/${announcement.slug}`}>
            View public page
          </Link>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <div className="admin-grid">
        <form action={updateAnnouncementAction} className="form">
          <input type="hidden" name="id" value={announcement.id} />
          <label className="field">
            <span>Title</span>
            <input className="input" name="title" defaultValue={announcement.title} maxLength={140} required />
          </label>
          <label className="field">
            <span>Summary</span>
            <input className="input" name="summary" defaultValue={announcement.summary ?? ""} maxLength={300} />
          </label>
          <label className="field">
            <span>Body</span>
            <textarea className="textarea textarea-tall" name="body" defaultValue={announcement.body} required />
          </label>
          <label className="field">
            <span>Category</span>
            <select className="select" name="category" defaultValue={announcement.category}>
              {ANNOUNCEMENT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {titleCase(category)}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" name="pinned" defaultChecked={announcement.pinned} />
            <span>Pinned</span>
          </label>
          <div className="form-foot">
            <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
          </div>
        </form>

        <aside className="stack stack-lg">
          <div className="panel">
            <div className="panel-head">
              <h3>Publication</h3>
            </div>
            {announcement.status !== "published" ? (
              <form action={publishAnnouncementAction}>
                <input type="hidden" name="id" value={announcement.id} />
                <SubmitButton className="btn btn-primary btn-block" pendingLabel="Publishing…">
                  Publish now
                </SubmitButton>
              </form>
            ) : (
              <p className="hint" style={{ margin: 0 }}>
                {announcement.published_at
                  ? `Published ${formatFullDate(announcement.published_at)}. `
                  : "Published. "}
                Publishing again will not repost to Discord.
              </p>
            )}
            {announcement.status !== "archived" ? (
              <form action={archiveAnnouncementAction} style={{ marginTop: 12 }}>
                <input type="hidden" name="id" value={announcement.id} />
                <SubmitButton className="btn btn-block" pendingLabel="Archiving…">
                  Archive
                </SubmitButton>
              </form>
            ) : null}
          </div>
          <div className="hint">
            <p style={{ marginBottom: 8 }}>Source: {announcement.source === "iris" ? "Discord (Iris)" : "Atlas One"}</p>
            <p style={{ margin: 0 }}>Author: {announcement.author_name}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
