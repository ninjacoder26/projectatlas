import Link from "next/link";
import type { Metadata } from "next";
import { requireMemberPage } from "@/lib/auth/viewer";
import { createProjectAction } from "@/lib/actions/projects";
import { ProjectForm } from "@/components/project-form";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Submit a project" };

export default async function NewProjectPage() {
  await requireMemberPage("/workshop/new");
  return (
    <div className="shell page page-workshop">
      <div className="narrow" style={{ margin: "0 auto" }}>
        <Link href="/workshop" className="meta" style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }}>
          ← Workshop
        </Link>
        <PageHeader
          title="Submit a project"
          description="Show what you are building. A short description, what it is made with and a link are enough; the workshop is for works in progress as much as finished things."
        />
        <ProjectForm action={createProjectAction} submitLabel="Save project" />
      </div>
    </div>
  );
}
