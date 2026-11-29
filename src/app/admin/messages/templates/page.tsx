import Link from "next/link";
import { listTemplates } from "@/actions/messages";
import { Button } from "@/app/components/ui/button";
import {
  Card,
  CardContent,
} from "@/app/components/ui/card";
import { SYSTEM_TEMPLATES, renderSystemEmail } from "@/lib/messaging/system-templates";
import { TemplatesTable, type TemplateRow } from "../_components/message-tables";

export default async function TemplatesPage() {
  const templates = await listTemplates();
  const byName = new Map(templates.map((t) => [t.name, t]));
  const systemNames = new Set(SYSTEM_TEMPLATES.map((s) => s.name));

  // Automatic messages first (with or without a saved row), then everything else.
  const rows: TemplateRow[] = [
    ...(await Promise.all(SYSTEM_TEMPLATES.map(async (s): Promise<TemplateRow> => {
      const row = byName.get(s.name);
      // Automatic emails go out in the branded shell; preview them that way, variables left visible.
      const previewHtml =
        row?.channel === "EMAIL"
          ? (
              await renderSystemEmail(
                { subject: row.subject ?? undefined, body: row.body },
                { vars: Object.fromEntries(s.variables.map((v) => [v, `{{${v}}}`])) },
              )
            ).body
          : undefined;
      return {
        id: s.name,
        templateId: row?.id,
        name: s.label,
        systemName: s.name,
        description: s.description,
        channel: row?.channel ?? s.channel,
        subject: row?.subject ?? "",
        body: row?.body ?? "",
        variables: s.variables,
        type: "Automatic",
        status: row ? "Set up" : "Not set up",
        system: { variables: s.variables, required: s.required },
        previewHtml,
      };
    }))),
    ...templates
      .filter((t) => !systemNames.has(t.name))
      .map((t): TemplateRow => ({
        id: t.id,
        templateId: t.id,
        name: t.name,
        channel: t.channel,
        subject: t.subject ?? "",
        body: t.body,
        variables: t.variables,
        type: "Custom",
      })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Templates</h1>
          <p className="text-sm text-muted-foreground">
            Reusable bodies for bulk email and SMS. Use{" "}
            <code className="text-xs bg-muted px-1 py-0.5 rounded">
              {"{{firstName}}"}
            </code>{" "}
            and similar variables for per-recipient substitution.{" "}
            <strong className="font-medium">Automatic</strong> ones are sent by the site on its own; edit their
            wording here.
          </p>
        </div>
        <Button asChild size="sm">
          <Link href="/admin/messages/templates/new">New template</Link>
        </Button>
      </div>

      <Card>
        <CardContent>
          <TemplatesTable templates={rows} />
        </CardContent>
      </Card>
    </div>
  );
}
