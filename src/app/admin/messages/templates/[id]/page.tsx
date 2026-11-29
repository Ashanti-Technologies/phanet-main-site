import { notFound } from "next/navigation";
import { getTemplate } from "@/actions/messages";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/card";
import { systemTemplate } from "@/lib/messaging/system-templates";
import { TemplateForm } from "../_components/template-form";

export default async function EditTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tpl = await getTemplate(id);
  if (!tpl) notFound();
  const s = systemTemplate(tpl.name);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{s?.label ?? tpl.name}</h1>
        {s && <p className="text-sm text-muted-foreground">{s.description}</p>}
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Template details</CardTitle>
        </CardHeader>
        <CardContent>
          <TemplateForm
            initial={{
              id: tpl.id,
              name: tpl.name,
              channel: tpl.channel,
              subject: tpl.subject ?? "",
              body: tpl.body,
            }}
            system={s && { variables: s.variables, required: s.required }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
