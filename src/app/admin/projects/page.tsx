import Link from "next/link";
import { Plus } from "lucide-react";
import { getAdminProjects } from "@/actions/projects";
import { can, requirePermission } from "@/lib/auth-guard";
import { formatMoney } from "@/lib/format";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { EmptyBox } from "@/app/admin/_components/form-bits";
import { ProjectsTable } from "./_components/projects-table";

export default async function AdminProjectsPage() {
  await requirePermission("read", "Project");
  const [projects, canCreate] = await Promise.all([getAdminProjects(), can("create", "Project")]);
  const active = projects.filter((p) => p.status === "ACTIVE");
  const sum = (key: "raised" | "targetAmount") => active.reduce((s, p) => s + Math.round(p[key] * 100), 0) / 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">
            {active.length === 0
              ? "Fundraising projects people can pledge towards on the public Projects page. None is active right now."
              : `${active.length} active, with ${formatMoney(sum("raised"))} raised of ${formatMoney(sum("targetAmount"))}. Active projects take pledges on the public Projects page.`}
          </p>
        </div>
        {canCreate && (
          <Button asChild size="sm">
            <Link href="/admin/projects/new">
              <Plus className="mr-1.5 h-4 w-4" /> New project
            </Link>
          </Button>
        )}
      </div>

      {projects.length === 0 ? (
        <EmptyBox>No projects yet. Create one and it appears on the public Projects page, ready for pledges.</EmptyBox>
      ) : (
        <Card>
          <CardContent>
            <ProjectsTable projects={projects} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
