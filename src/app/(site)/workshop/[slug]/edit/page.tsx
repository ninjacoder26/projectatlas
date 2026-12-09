import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getProjectBySlug } from "@/lib/projects";
import { requireViewerPage } from "@/lib/auth/viewer";
import { can } from "@/lib/permissions";
import { updateProjectAction } from "@/lib/actions/projects";
import { ProjectForm } from "@/components/project-form";
import { PageHeader } from "@/components/ui";
import { BackLink } from "@/components/back-link";

export const metadata: Metadata = { title: "Edit project" };

export default async function EditProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await requireViewerPage(`/workshop/${slug}/edit`);
  const project = await getProjectBySlug(slug);
  if (!project) notFound();
  const isCreator = project.creator_discord_id === viewer.member.discord_id;
  const isReviewer = can(viewer.permissions, "projects.review");
  if (!isCreator && !isReviewer) redirect(`/workshop/${slug}`);
  if (isCreator && !isReviewer && !["draft", "submitted", "rejected"].includes(project.status)) {
    redirect(`/workshop/${slug}?error=approved-projects-are-edited-by-reviewers`);
  }

  return (
    <div className="shell page page-workshop">
      <div className="narrow" style={{ margin: "0 auto" }}>
        <BackLink href={`/workshop/${project.slug}`} label={project.title} />
        <div style={{ marginTop: 16 }}>
          <PageHeader
            title="Edit project"
            description={
              isReviewer && !isCreator
                ? "You are editing another member's project as a reviewer."
                : "Changes to an approved project are reviewed again before they appear."
            }
          />
        </div>
        <ProjectForm action={updateProjectAction} project={project} submitLabel="Save changes" />
      </div>
    </div>
  );
}
