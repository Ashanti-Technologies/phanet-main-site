import Link from "next/link";
import { prisma } from "@/lib/database";
import { requirePermission } from "@/lib/auth-guard";
import { statementYear } from "@/lib/statements";
import { formatMoney } from "@/lib/format";
import { FilterTabs } from "@/app/admin/_components/filter-tabs";
import { Card, CardContent } from "@/app/components/ui/card";
import { Stat } from "@/app/admin/_components/stat";
import { GiversTable } from "./_components/givers-table";

export default async function StatementsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  await requirePermission("read", "Income");
  const thisYear = new Date().getUTCFullYear();
  const year = statementYear((await searchParams).year) ?? thisYear;
  // Same scope as the PDF (giftsForYear): event registration fees aren't gifts.
  const inYear = {
    voidedAt: null,
    eventRegistrationId: null,
    receivedAt: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) },
  };

  const [byMember, unattributed] = await Promise.all([
    prisma.income.groupBy({
      by: ["memberId"],
      where: { ...inYear, memberId: { not: null } },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.income.aggregate({ where: { ...inYear, memberId: null }, _sum: { amount: true }, _count: true }),
  ]);
  const members = await prisma.member.findMany({
    where: { id: { in: byMember.map((r) => r.memberId!) } },
    select: { id: true, fullName: true, household: { select: { id: true, name: true } } },
  });
  const memberById = new Map(members.map((m) => [m.id, m]));
  const rows = byMember
    .map((r) => {
      const m = memberById.get(r.memberId!);
      return m
        ? {
            id: m.id,
            fullName: m.fullName,
            household: m.household,
            gifts: r._count,
            total: r._sum.amount?.toNumber() ?? 0,
          }
        : null;
    })
    .filter((r) => r !== null)
    .sort((a, b) => b.total - a.total);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-3xl font-semibold tracking-tight">Giving statements</h1>
          <p className="text-sm text-muted-foreground">
            A PDF of everything a member or household gave in a year. Gifts with no member linked appear on no statement. Members can also download their own from the member portal.
          </p>
        </div>
        <FilterTabs
          label="Year"
          value={String(year)}
          tabs={Array.from({ length: 5 }, (_, i) => thisYear - i).map((y) => ({
            value: String(y),
            label: String(y),
            href: `/admin/finance/statements?year=${y}`,
          }))}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={`Givers in ${year}`} value={rows.length.toLocaleString("en-GB")} />
        <Stat label="Given by members" value={formatMoney(rows.reduce((s, r) => s + Math.round(r.total * 100), 0) / 100)} />
        <Link
          href={`/admin/finance/income?from=${year}-01-01&to=${year}-12-31&linked=no&status=active`}
          className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring [&>*]:h-full [&>*]:transition-colors hover:[&>*]:bg-muted/40"
        >
          <Stat
            label={`No member linked (${unattributed._count.toLocaleString("en-GB")} ${unattributed._count === 1 ? "gift" : "gifts"})`}
            value={formatMoney(unattributed._sum.amount?.toNumber() ?? 0)}
          />
        </Link>
      </div>

      <Card>
        <CardContent>
          <GiversTable rows={rows} year={year} />
        </CardContent>
      </Card>
    </div>
  );
}
