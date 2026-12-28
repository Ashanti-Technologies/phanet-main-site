import Link from "next/link";
import { notFound } from "next/navigation";
import { getBatch } from "@/actions/messages";
import { can } from "@/lib/auth-guard";
import { Card, CardContent } from "@/app/components/ui/card";
import { parseTableQuery, type TableSearchParams } from "@/app/components/data-table/search-params";
import { Panel } from "@/app/admin/_components/analytics/panel";
import { Stat } from "@/app/admin/_components/stat";
import { StatusBadge } from "@/app/admin/_components/status-badge";
import { emailBodyHtml } from "@/lib/messaging/compose";
import { renderSystemEmail } from "@/lib/messaging/system-templates";
import { formatDateTime } from "@/lib/format";
import { RecipientsTable } from "../../_components/message-tables";
import { CHANNEL_LABEL } from "@/lib/messaging/compose";
import { MessagePreview } from "../../_components/message-preview";

function took(from: Date | null, to: Date | null) {
  if (!from || !to) return null;
  const s = Math.max(0, Math.round((to.getTime() - from.getTime()) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export default async function SentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<TableSearchParams>;
}) {
  const { id } = await params;
  const query = parseTableQuery(await searchParams, ["status"]);
  const [data, canSeeMembers] = await Promise.all([
    getBatch(id, { q: query.q, page: query.page, pageSize: query.pageSize, status: query.filters.status }),
    can("read", "Member"),
  ]);
  if (!data) notFound();
  const { batch, counts } = data;

  const logged = Object.values(counts).reduce((a, b) => a + b, 0);
  const recipients = Math.max(batch.recipients, logged);
  // Accepted by the provider, whether or not a delivery report followed.
  const sent = counts.SENT + counts.DELIVERED + counts.BOUNCED;
  const duration = took(batch.startedAt, batch.finishedAt);

  // Emails are shown in the shell they went out in, with {{variables}} left visible.
  const tokens = [...`${batch.subject ?? ""} ${batch.body}`.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]);
  const email =
    batch.channel === "EMAIL"
      ? await renderSystemEmail(
          { subject: batch.subject ?? undefined, body: emailBodyHtml(batch.body) },
          { vars: Object.fromEntries(tokens.map((t) => [t, `{{${t}}}`])) },
        )
      : null;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href="/admin/messages/batches" className="text-sm text-muted-foreground hover:text-foreground">
          ← Sent
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight break-words">{batch.name}</h1>
          <StatusBadge status={batch.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {CHANNEL_LABEL[batch.channel]} · {formatDateTime(batch.finishedAt ?? batch.createdAt)}
          {data.sentBy ? ` · by ${data.sentBy}` : data.automatic ? " · by the site" : ""}
          {duration && ` · took ${duration}`}
          {batch.template && ` · template “${batch.template.name}”`}
        </p>
        <p className="text-sm">
          <span className="text-muted-foreground">Audience:</span> {data.audience}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Recipients" value={recipients.toLocaleString("en-GB")} />
        <Stat label="Sent" value={sent.toLocaleString("en-GB")} />
        {batch.channel === "SMS" && (
          <>
            <Stat label="Delivered" value={counts.DELIVERED.toLocaleString("en-GB")} tone={counts.DELIVERED ? "success" : undefined} />
            <Stat label="Bounced" value={counts.BOUNCED.toLocaleString("en-GB")} tone={counts.BOUNCED ? "warning" : undefined} />
          </>
        )}
        <Stat label="Failed" value={counts.FAILED.toLocaleString("en-GB")} tone={counts.FAILED ? "danger" : undefined} />
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">
        Sent means the provider accepted it.{" "}
        {batch.channel === "SMS"
          ? "Delivered and bounced come from the SMS provider's delivery reports, when it sends them."
          : "Email delivery isn't reported back, so emails stay at sent."}
      </p>

      <div className={`grid items-start gap-4 ${data.errors.length ? "lg:grid-cols-[minmax(0,1fr)_22rem]" : "max-w-3xl"}`}>
        <Panel title="Message">
          {email ? (
            <MessagePreview channel="EMAIL" subject={email.subject} html={email.body} />
          ) : (
            <MessagePreview channel="SMS" text={batch.body} />
          )}
        </Panel>

        {data.errors.length > 0 && (
          <Panel title="Why sends failed" description="Most common first.">
            <ul className="space-y-2 text-sm">
              {data.errors.map((e) => (
                <li key={e.error} className="flex items-start justify-between gap-4">
                  <span className="break-words">{e.error}</span>
                  <span className="font-mono tabular-nums text-muted-foreground">{e.count.toLocaleString("en-GB")}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Recipients</h2>
          {!data.canSeeAddresses && (
            <p className="text-sm text-muted-foreground">
              Addresses are hidden: seeing them needs permission to view members&apos; contact details.
            </p>
          )}
        </div>
        <Card>
          <CardContent>
            <RecipientsTable
              logs={data.logs}
              total={data.total}
              canSeeMembers={canSeeMembers}
              canSeeAddresses={data.canSeeAddresses}
            />
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
