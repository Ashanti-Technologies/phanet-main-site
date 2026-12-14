import Link from "next/link";
import { requirePermission } from "@/lib/auth-guard";
import { prisma } from "@/lib/database";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { AuditTable } from "./_components/audit-table";

const WINDOWS = [7, 30, 90];
const LIMIT = 2000;

// ponytail: capped at LIMIT rows per window, add cursor paging if a window overflows.
function loadAudit(days: number) {
  return prisma.auditLog.findMany({
    where: { createdAt: { gte: new Date(Date.now() - days * 86_400_000) } },
    orderBy: { createdAt: "desc" },
    take: LIMIT,
    include: { actor: { select: { name: true, email: true } } },
  });
}

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requirePermission("read", "AuditLog");
  const asked = Number((await searchParams).days);
  const days = WINDOWS.includes(asked) ? asked : 30;

  const rows = await loadAudit(days);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Audit log</h1>
        <p className="text-sm text-muted-foreground">Every change made in the admin site: who did it, and when.</p>
      </div>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="text-base">
            {rows.length === LIMIT ? `Latest ${LIMIT} entries` : `${rows.length} entries`} in the last {days} days
          </CardTitle>
          <nav className="flex gap-1 text-sm" aria-label="Time window">
            {WINDOWS.map((d) => (
              <Link
                key={d}
                href={`?days=${d}`}
                aria-current={d === days ? "page" : undefined}
                className={cn(
                  "rounded-md px-2.5 py-1 transition-colors hover:bg-muted",
                  d === days ? "bg-muted font-medium" : "text-muted-foreground",
                )}
              >
                {d} days
              </Link>
            ))}
          </nav>
        </CardHeader>
        <CardContent>
          <AuditTable
            rows={rows.map((r) => ({
              id: r.id,
              createdAt: r.createdAt,
              actor: r.actor.name || r.actor.email,
              action: r.action,
              subject: r.subject,
              subjectId: r.subjectId,
              meta: r.meta == null ? "" : JSON.stringify(r.meta, null, 2),
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
