import type { Metadata } from "next";
import { requireMemberPage } from "@/lib/auth/viewer";
import { createProjectAction } from "@/lib/actions/projects";
import { ProjectForm } from "@/components/project-form";
import { PageHeader } from "@/components/ui";
import { BackLink } from "@/components/back-link";

export const metadata: Metadata = { title: "Submit a project" };

export default async function NewProjectPage() {
  await requireMemberPage("/workshop/new");
  return (
    <div className="shell page page-workshop">
      <div className="narrow" style={{ margin: "0 auto" }}>
        <BackLink href="/workshop" label="Workshop" />
        <div style={{ marginTop: 16 }}>
          <PageHeader
            title="Submit a project"
            description="Show what you are building. A short description, what it is made with and a link are enough. Works in progress belong here too."
          />
        </div>
        <ProjectForm action={createProjectAction} submitLabel="Save project" />
      </div>
    </div>
  );
}
