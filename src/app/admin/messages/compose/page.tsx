import { can, requirePermission } from "@/lib/auth-guard";
import { listTemplates } from "@/actions/messages";
import { getChurchUnits } from "@/actions/church-units";
import { listTags } from "@/actions/tags";
import { systemTemplate } from "@/lib/messaging/system-templates";
import { ComposeForm } from "./_components/compose-form";

export default async function ComposePage() {
  await requirePermission("send", "Message");
  // Sending is its own permission: templates, tags and Sent are extras a sender may not hold.
  const [canTemplates, canTags, canSeeSent] = await Promise.all([
    can("read", "MessageTemplate"),
    can("read", "Tag"),
    can("read", "MessageBatch"),
  ]);
  const [templates, units, tags] = await Promise.all([
    canTemplates ? listTemplates() : [],
    getChurchUnits(true),
    canTags ? listTags() : [],
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Compose</h1>
        <p className="text-sm text-muted-foreground">
          Send one email or text to a group of members. Each person gets their own copy, with their name filled in.
        </p>
      </div>
      <ComposeForm
        // Automatic messages need values only the site can fill in, so they aren't offered here.
        templates={templates
          .filter((t) => !systemTemplate(t.name))
          .map((t) => ({ id: t.id, name: t.name, channel: t.channel, subject: t.subject, body: t.body }))}
        units={units.map((u) => ({ id: u.id, name: u.name }))}
        tags={tags.map((t) => ({ id: t.id, label: t.label }))}
        canSeeSent={canSeeSent}
      />
    </div>
  );
}
