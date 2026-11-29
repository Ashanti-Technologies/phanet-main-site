import { requirePermission } from "@/lib/auth-guard";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/card";
import { systemTemplate } from "@/lib/messaging/system-templates";
import { TemplateForm } from "../_components/template-form";

export default async function NewTemplatePage({
  searchParams,
}: {
  searchParams: Promise<{ system?: string }>;
}) {
  await requirePermission("create", "MessageTemplate");
  const s = systemTemplate((await searchParams).system ?? "");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{s?.label ?? "New template"}</h1>
        {s && <p className="text-sm text-muted-foreground">{s.description}</p>}
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Template details</CardTitle>
        </CardHeader>
        <CardContent>
          <TemplateForm
            initial={
              s
                ? { name: s.name, channel: s.channel, subject: "", body: "" }
                : { name: "", channel: "EMAIL", subject: "", body: "" }
            }
            system={s && { variables: s.variables, required: s.required }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
