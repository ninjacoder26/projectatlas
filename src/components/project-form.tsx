import { DEV_STATUSES, PROJECT_CATEGORIES, type ProjectRow } from "@/lib/projects";
import { SubmitButton } from "@/components/submit-button";
import { titleCase } from "@/lib/format";

/**
 * Shared project form for creating and editing. Fields map directly onto the
 * validated server action; the `submit` checkbox is what moves a draft into
 * review, so there is no separate hidden workflow.
 */
export function ProjectForm({
  action,
  project,
  submitLabel,
}: {
  action: (formData: FormData) => Promise<never>;
  project?: ProjectRow;
  submitLabel: string;
}) {
  return (
    <form action={action} className="form">
      {project ? (
        <>
          <input type="hidden" name="id" value={project.id} />
          <input type="hidden" name="slug" value={project.slug} />
        </>
      ) : null}
      <div className="form-grid">
        <label className="field span-2">
          <span>Project title</span>
          <input
            className="input"
            name="title"
            defaultValue={project?.title}
            maxLength={120}
            required
            placeholder="A short, recognisable name"
          />
        </label>
        <label className="field span-2">
          <span>One-line description</span>
          <input
            className="input"
            name="tagline"
            defaultValue={project?.tagline}
            maxLength={160}
            required
            placeholder="What it is, in a sentence"
          />
        </label>
        <label className="field">
          <span>Category</span>
          <select className="select" name="category" defaultValue={project?.category ?? "game"}>
            {PROJECT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {titleCase(category)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Development status</span>
          <select className="select" name="dev_status" defaultValue={project?.dev_status ?? "concept"}>
            {DEV_STATUSES.map((status) => (
              <option key={status} value={status}>
                {titleCase(status.replace(/_/g, " "))}
              </option>
            ))}
          </select>
        </label>
        <label className="field span-2">
          <span>Description</span>
          <textarea
            className="textarea textarea-tall"
            name="description"
            defaultValue={project?.description}
            maxLength={20000}
            required
            placeholder={"What it does, how it works, what is next.\n\nMarkdown is supported: **bold**, lists, links."}
          />
        </label>
        <label className="field span-2">
          <span>Technologies</span>
          <input
            className="input"
            name="technologies"
            defaultValue={project?.technologies.join(", ")}
            placeholder="Godot, TypeScript, PostgreSQL"
          />
          <span className="hint">Comma separated. These become filters and tags on your project.</span>
        </label>
        <label className="field">
          <span>Repository URL</span>
          <input
            className="input"
            name="repo_url"
            type="url"
            defaultValue={project?.repo_url ?? ""}
            placeholder="https://github.com/..."
          />
        </label>
        <label className="field">
          <span>Demo URL</span>
          <input
            className="input"
            name="demo_url"
            type="url"
            defaultValue={project?.demo_url ?? ""}
            placeholder="https://..."
          />
        </label>
        <label className="field span-2">
          <span>Screenshot URL</span>
          <input
            className="input"
            name="image_url"
            type="url"
            defaultValue={project?.image_url ?? ""}
            placeholder="https://... (optional)"
          />
        </label>
        <label className="field span-2">
          <span>Contributors</span>
          <input
            className="input"
            name="contributors"
            placeholder="Discord IDs, comma separated"
          />
          <span className="hint">
            Contributors must have signed in to Atlas One at least once. You are always listed as the
            creator.
          </span>
        </label>
      </div>
      <div className="form-foot">
        <SubmitButton pendingLabel="Saving…">{submitLabel}</SubmitButton>
        <label className="check">
          <input type="checkbox" name="submit" defaultChecked={project?.status !== "draft"} />
          <span>Submit for review</span>
        </label>
      </div>
      <p className="hint" style={{ margin: 0 }}>
        Projects are reviewed before they appear in the Workshop. You can keep editing a draft at any
        time.
      </p>
    </form>
  );
}
