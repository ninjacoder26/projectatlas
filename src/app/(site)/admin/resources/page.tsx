import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/viewer";
import { listResources, RESOURCE_CATEGORIES } from "@/lib/resources";
import {
  createResourceAction,
  setResourceStatusAction,
  updateResourceAction,
} from "@/lib/actions/admin/content";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, Notice } from "@/components/ui";
import { titleCase } from "@/lib/format";

export const metadata: Metadata = { title: "Resources · Admin" };

export default async function AdminResourcesPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requirePermissionPage("resources.manage");
  const messages = await searchParams;
  const resources = await listResources({ includeDrafts: true });

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Resources</h1>
          <p>
            Guides, references, tools and pointers to Discord channels. Keep the list short and
            useful; it is not a link dump.
          </p>
        </div>
      </div>
      <Notice notice={messages.notice} error={messages.error} />

      <div className="admin-grid">
        <section>
          <div className="section-head">
            <h2>All resources</h2>
            <span className="more">{resources.length}</span>
          </div>
          {resources.length === 0 ? (
            <EmptyState title="No resources yet">
              Add a guide, a tool or a reference with the form on the right.
            </EmptyState>
          ) : (
            <div className="stack" style={{ gap: 12 }}>
              {resources.map((resource) => (
                <div className="panel" key={resource.id} style={{ padding: 16 }}>
                  <div className="panel-head" style={{ marginBottom: 8 }}>
                    <div>
                      <h3 style={{ fontSize: "var(--text-sm)" }}>{resource.title}</h3>
                      <p className="hint" style={{ margin: "3px 0 0" }}>
                        {titleCase(resource.category)} · {titleCase(resource.status)} · {resource.author_name}
                      </p>
                    </div>
                    <form action={setResourceStatusAction} className="inline-form">
                      <input type="hidden" name="id" value={resource.id} />
                      <input type="hidden" name="status" value={resource.status === "published" ? "draft" : "published"} />
                      <SubmitButton className="btn btn-sm" pendingLabel="…">
                        {resource.status === "published" ? "Unpublish" : "Publish"}
                      </SubmitButton>
                    </form>
                  </div>
                  <details>
                    <summary className="hint" style={{ cursor: "pointer" }}>Edit</summary>
                    <form action={updateResourceAction} className="form" style={{ marginTop: 12, gap: 12 }}>
                      <input type="hidden" name="id" value={resource.id} />
                      <label className="field">
                        <span>Title</span>
                        <input className="input" name="title" defaultValue={resource.title} required />
                      </label>
                      <label className="field">
                        <span>Summary</span>
                        <input className="input" name="summary" defaultValue={resource.summary} maxLength={500} required />
                      </label>
                      <label className="field">
                        <span>Details</span>
                        <textarea className="textarea" name="body" defaultValue={resource.body ?? ""} />
                      </label>
                      <div className="form-grid">
                        <label className="field">
                          <span>Category</span>
                          <select className="select" name="category" defaultValue={resource.category}>
                            {RESOURCE_CATEGORIES.map((category) => (
                              <option key={category} value={category}>
                                {titleCase(category)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          <span>Status</span>
                          <select className="select" name="status" defaultValue={resource.status === "draft" ? "draft" : "published"}>
                            <option value="published">Published</option>
                            <option value="draft">Draft</option>
                          </select>
                        </label>
                        <label className="field">
                          <span>Link</span>
                          <input className="input" name="url" defaultValue={resource.url ?? ""} type="url" />
                        </label>
                        <label className="field">
                          <span>Discord channel ID</span>
                          <input className="input" name="discord_channel_id" defaultValue={resource.discord_channel_id ?? ""} />
                        </label>
                      </div>
                      <label className="check">
                        <input type="checkbox" name="pinned" defaultChecked={resource.pinned} />
                        <span>Pinned</span>
                      </label>
                      <div className="form-foot">
                        <SubmitButton className="btn btn-sm" pendingLabel="Saving…">Save</SubmitButton>
                      </div>
                    </form>
                  </details>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="section-head">
            <h2>New resource</h2>
          </div>
          <form action={createResourceAction} className="form">
            <label className="field">
              <span>Title</span>
              <input className="input" name="title" maxLength={140} required />
            </label>
            <label className="field">
              <span>Summary</span>
              <textarea className="textarea" name="summary" maxLength={500} style={{ minHeight: 80 }} required />
            </label>
            <label className="field">
              <span>Details (optional)</span>
              <textarea className="textarea" name="body" />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Category</span>
                <select className="select" name="category" defaultValue="guide">
                  {RESOURCE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {titleCase(category)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Status</span>
                <select className="select" name="status" defaultValue="published">
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
              </label>
              <label className="field">
                <span>Link</span>
                <input className="input" name="url" type="url" placeholder="https://" />
              </label>
              <label className="field">
                <span>Discord channel ID</span>
                <input className="input" name="discord_channel_id" placeholder="For Discord links" />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" name="pinned" />
              <span>Pin to the top</span>
            </label>
            <div className="form-foot">
              <SubmitButton pendingLabel="Saving…">Create resource</SubmitButton>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
