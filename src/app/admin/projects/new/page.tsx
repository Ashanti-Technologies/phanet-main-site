import Link from "next/link";
import { requirePermission } from "@/lib/auth-guard";
import { Card, CardContent } from "@/app/components/ui/card";
import { ProjectForm } from "../_components/project-form";

export default async function NewProjectPage() {
  await requirePermission("create", "Project");
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href="/admin/projects" className="text-sm text-muted-foreground hover:text-foreground">
          ← Projects
        </Link>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">New project</h1>
          <p className="text-sm text-muted-foreground">
            Something people can pledge towards. Images are added on the next screen.
          </p>
        </div>
      </div>
      <Card className="max-w-3xl">
        <CardContent>
          <ProjectForm />
        </CardContent>
      </Card>
    </div>
  );
}
