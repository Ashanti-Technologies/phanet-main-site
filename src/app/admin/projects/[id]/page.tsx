import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { getProjectById } from "@/actions/projects";
import { getCommitmentsByProject, getPledgeTotals } from "@/actions/commitments";
import { can, requirePermission } from "@/lib/auth-guard";
import { formatDate, formatMoney } from "@/lib/format";
import { serializePrisma } from "@/lib/serializers/serializePrisma";
import { parseTableQuery, type TableSearchParams } from "@/app/components/data-table/search-params";
import { TabsContent } from "@/app/components/animate-ui/components/animate/tabs";
import { Card, CardContent } from "@/app/components/ui/card";
import { EventTabs, type EventTab } from "@/app/admin/content/events/[id]/_components/event-tabs";
import { Stat } from "@/app/admin/_components/stat";
import { StatusBadge } from "@/app/admin/_components/status-badge";
import { DeleteProject, ProjectForm } from "../_components/project-form";
import { FUNDING_LABELS } from "@/app/admin/finance/_components/labels";
import { ExportButton } from "./_components/export-button";
import { PledgesTable, type PledgeRow } from "./_components/pledges-table";
import { ProjectImages } from "./_components/project-images";
import { ProjectProofUploads } from "./_components/project-proof-uploads";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<TableSearchParams>;
}

export default async function ProjectPage({ params, searchParams }: Props) {
  await requirePermission("read", "Project");
  const { id } = await params;
  const project = await getProjectById(id);
  if (!project) notFound();

  const [canPledges, canEdit, canDelete, canUpdates, canExport, canEditPledge, canRecord] = await Promise.all([
    can("read", "Commitment"),
    can("update", "Project"),
    can("delete", "Project"),
    can("create", "ProofUpload"),
    can("export", "Commitment"),
    can("update", "Commitment"),
    can("create", "Income"),
  ]);

  const query = parseTableQuery(await searchParams, ["status"]);
  const [pledges, totals] = canPledges
    ? await Promise.all([
        getCommitmentsByProject(id, {
          search: query.q,
          status: query.filters.status,
          sort: query.sort,
          page: query.page,
          limit: query.pageSize,
        }),
        getPledgeTotals(id),
      ])
    : [null, null];

  const target = Number(project.targetAmount);
  const raised = project.amountRaised;
  const pct = target > 0 ? Math.round((raised / target) * 100) : 0;
  const pledgeCount = totals ? totals.pending.count + totals.confirmed.count + totals.cancelled.count : 0;

  const tabs: EventTab[] = [
    ...(pledges ? [{ value: "pledges", label: "Pledges", badge: String(pledgeCount) }] : []),
    ...(canEdit ? [{ value: "details", label: "Details" }] : []),
    ...(canEdit ? [{ value: "images", label: "Images", badge: String(project.images.length) }] : []),
    ...(canUpdates ? [{ value: "updates", label: "Progress updates", badge: String(project.proofUploads.length) }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href="/admin/projects" className="text-sm text-muted-foreground hover:text-foreground">
          ← Projects
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold tracking-tight break-words">{project.title}</h1>
              <StatusBadge status={project.status} />
            </div>
            <p className="text-sm text-muted-foreground">
              {FUNDING_LABELS[project.fundingMode]} · created {formatDate(project.createdAt)}
            </p>
          </div>
          <Link
            href={`/projects/${project.id}`}
            target="_blank"
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            Public page <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Target" value={formatMoney(target)} />
        <Stat label={`Raised, ${pct}% of target`} value={formatMoney(raised)} tone={pct >= 100 ? "success" : undefined} />
        <Stat label="Still to raise" value={formatMoney(Math.max(Math.round((target - raised) * 100) / 100, 0))} />
        {totals && (
          <Stat
            label={`Pledged, not confirmed (${totals.pending.count.toLocaleString("en-GB")})`}
            value={formatMoney(totals.pending.amount)}
            tone={totals.pending.count ? "warning" : undefined}
          />
        )}
      </div>

      {tabs.length === 0 ? (
        <p className="max-w-prose whitespace-pre-line text-sm">{project.description}</p>
      ) : (
        <EventTabs tabs={tabs}>
          {pledges && (
            <TabsContent value="pledges" className="space-y-3">
              {canExport && <ExportButton projectId={id} projectTitle={project.title} />}
              <Card>
                <CardContent>
                  <PledgesTable
                    pledges={serializePrisma(pledges.commitments) as PledgeRow[]}
                    total={pledges.pagination.total}
                    canEdit={canEditPledge}
                    canRecord={canRecord}
                  />
                </CardContent>
              </Card>
            </TabsContent>
          )}
          {canEdit && (
            <TabsContent value="details" className="space-y-4">
              <Card>
                <CardContent>
                  <ProjectForm
                    project={{
                      id: project.id,
                      title: project.title,
                      description: project.description,
                      targetAmount: target,
                      fundingMode: project.fundingMode,
                      status: project.status,
                    }}
                  />
                </CardContent>
              </Card>
              {canDelete && <DeleteProject id={project.id} title={project.title} pledges={pledgeCount} />}
            </TabsContent>
          )}
          {canEdit && (
            <TabsContent value="images">
              <Card>
                <CardContent>
                  <ProjectImages projectId={project.id} title={project.title} initial={project.images} />
                </CardContent>
              </Card>
            </TabsContent>
          )}
          {canUpdates && (
            <TabsContent value="updates">
              <Card>
                <CardContent>
                  <ProjectProofUploads projectId={project.id} proofs={project.proofUploads} />
                </CardContent>
              </Card>
            </TabsContent>
          )}
        </EventTabs>
      )}
    </div>
  );
}
