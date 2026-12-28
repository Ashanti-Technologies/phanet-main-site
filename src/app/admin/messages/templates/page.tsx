import Link from "next/link";
import { Plus } from "lucide-react";
import { listTemplates } from "@/actions/messages";
import { can } from "@/lib/auth-guard";
import { Button } from "@/app/components/ui/button";
import {
  Card,
  CardContent,
} from "@/app/components/ui/card";
import { emailBodyHtml } from "@/lib/messaging/compose";
import { SYSTEM_TEMPLATES, renderSystemEmail } from "@/lib/messaging/system-templates";
import { TemplatesTable, type TemplateRow } from "../_components/message-tables";

/** An email as it is sent (branded shell), with its variables left visible. */
async function preview(subject: string | null, body: string, variables: string[]) {
  const mail = await renderSystemEmail(
    { subject: subject ?? undefined, body: emailBodyHtml(body) },
    { vars: Object.fromEntries(variables.map((v) => [v, `{{${v}}}`])) },
  );
  return mail.body;
}

export default async function TemplatesPage() {
  const [templates, canCreate, canEdit] = await Promise.all([
    listTemplates(),
    can("create", "MessageTemplate"),
    can("update", "MessageTemplate"),
  ]);
  const byName = new Map(templates.map((t) => [t.name, t]));
  const systemNames = new Set(SYSTEM_TEMPLATES.map((s) => s.name));
  const usage = (t?: (typeof templates)[number]) => ({
    lastSent: t?.batches[0]?.createdAt.toISOString() ?? null,
    uses: t?._count.batches ?? 0,
  });

  // Automatic messages first (with or without a saved row), then everything else.
  const rows: TemplateRow[] = [
    ...(await Promise.all(SYSTEM_TEMPLATES.map(async (s): Promise<TemplateRow> => {
      const row = byName.get(s.name);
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
        previewHtml: row?.channel === "EMAIL" ? await preview(row.subject, row.body, s.variables) : undefined,
        ...usage(row),
      };
    }))),
    ...(await Promise.all(
      templates
        .filter((t) => !systemNames.has(t.name))
        .map(async (t): Promise<TemplateRow> => ({
          id: t.id,
          templateId: t.id,
          name: t.name,
          channel: t.channel,
          subject: t.subject ?? "",
          body: t.body,
          variables: t.variables,
          type: "Custom",
          previewHtml: t.channel === "EMAIL" ? await preview(t.subject, t.body, t.variables) : undefined,
          ...usage(t),
        })),
    )),
  ];

  const notSetUp = rows.filter((r) => r.status === "Not set up").length;
  const custom = rows.filter((r) => r.type === "Custom").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-3xl font-semibold tracking-tight">Templates</h1>
          <p className="text-sm text-muted-foreground">
            {SYSTEM_TEMPLATES.length} messages the site sends by itself
            {notSetUp > 0 && ` (${notSetUp} not set up, so not sending)`} and {custom} of your own for Compose.
          </p>
        </div>
        {canCreate && (
          <Button asChild size="sm">
            <Link href="/admin/messages/templates?new=1" scroll={false}>
              <Plus className="mr-1.5 h-4 w-4" /> New template
            </Link>
          </Button>
        )}
      </div>

      <Card>
        <CardContent>
          <TemplatesTable templates={rows} canCreate={canCreate} canEdit={canEdit} />
        </CardContent>
      </Card>
    </div>
  );
}
