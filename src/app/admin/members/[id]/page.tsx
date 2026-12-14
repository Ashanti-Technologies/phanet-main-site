import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  Home,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  type LucideIcon,
} from "lucide-react";
import { getMemberById } from "@/actions/members";
import {
  getMemberPastoralCare,
  listTaskAssignableUsers,
} from "@/actions/pastoral";
import { prisma } from "@/lib/database";
import { can } from "@/lib/auth-guard";
import { normalizedPhoneVariants } from "@/lib/member-portal";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/app/components/ui/avatar";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/card";
import { TabsContent } from "@/app/components/animate-ui/components/animate/tabs";
import { StatusBadge, humanize } from "@/app/admin/_components/status-badge";
import { EventTabs, type EventTab } from "@/app/admin/content/events/[id]/_components/event-tabs";
import { MemberActions } from "./_components/member-actions";
import { PastoralCareTabs } from "./_components/pastoral-care-tabs";
import { DuplicateMembers, type DuplicateRow } from "./_components/duplicate-members";
import { findLikelyDuplicates } from "@/lib/member-merge";

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .map((p) => p[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?"
  );
}

function fmtDate(d: Date) {
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

function age(dob: Date) {
  const now = new Date();
  const d = new Date(dob);
  const birthdayPassed =
    now.getMonth() > d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() >= d.getDate());
  return now.getFullYear() - d.getFullYear() - (birthdayPassed ? 0 : 1);
}

function fmtEnum(v: string | null | undefined) {
  return v ? humanize(v) : null;
}

type FieldRow = readonly [label: string, value: React.ReactNode];

function filled(rows: FieldRow[]) {
  return rows.filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false);
}

export default async function MemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const member = await getMemberById(id);
  if (!member) notFound();

  const policy = { userId: member.userId, unitIds: member.units.map((u) => u.unitId) };
  const [canSeeGiving, canSeePrayers, canUpdate] = await Promise.all([
    can("read", "Commitment"),
    can("read", "PrayerRequest"),
    can("update", "Member", policy),
  ]);
  // Editing also needs contact details (the form saves them).
  const canEdit = canUpdate && !member.contactHidden;

  // Matching giving/prayers needs the real contact even when it's hidden from
  // this viewer; it stays on the server (only the matched records are shown).
  const contact = member.contactHidden
    ? await prisma.member.findUnique({ where: { id: member.id }, select: { email: true, phone: true } })
    : member;
  const matchEmail = contact?.email ?? null;

  // Giving: best-effort match by email (no migration link yet — see plan Phase 5).
  const [commitments, pastoral, users, invite, prayerMatches] = await Promise.all([
    matchEmail && canSeeGiving
      ? prisma.commitment.findMany({
        where: { email: matchEmail },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          projectId: true,
          project: { select: { title: true } },
          amountCommitted: true,
          confirmedAmount: true,
          status: true,
          createdAt: true,
        },
      })
      : [],
    getMemberPastoralCare(member.id),
    listTaskAssignableUsers().catch(() => []),
    prisma.memberInvite.findUnique({
      where: { memberId: member.id },
      select: { email: true, expiresAt: true, consumedAt: true },
    }),
    canSeePrayers ? getPrayerMatchesForMember({ ...member, email: matchEmail, phone: contact?.phone ?? null }) : [],
  ]);

  const duplicates = await loadDuplicates(member.id, canEdit);

  const pastoralProps = {
    memberId: member.id,
    users: users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
    })),
    visitations: pastoral.visitations.map((visit) => ({
      id: visit.id,
      visitedAt: visit.visitedAt.toISOString(),
      notes: visit.notes,
      visitedById: visit.visitedById,
      visitedBy: visit.visitedBy,
    })),
    tasks: pastoral.tasks.map((task) => ({
      id: task.id,
      title: task.title,
      notes: task.notes,
      dueAt: task.dueAt?.toISOString() ?? null,
      status: task.status,
      assignedToId: task.assignedToId,
      assignedTo: task.assignedTo,
    })),
    notes: pastoral.notes.map((note) => ({
      id: note.id,
      body: note.body,
      visibility: note.visibility,
      createdAt: note.createdAt.toISOString(),
      author: note.author,
    })),
    prayers: prayerMatches,
    permissions: pastoral.permissions,
  };

  const name = member.preferredName || member.fullName;
  const openTasks = pastoral.tasks.filter((t) => t.status === "OPEN").length;
  const count = (n: number) => (n ? String(n) : undefined);
  const tabs: EventTab[] = [
    { value: "profile", label: "Profile" },
    { value: "visitations", label: "Visitations", badge: count(pastoral.visitations.length) },
    { value: "tasks", label: "Tasks", badge: openTasks ? `${openTasks} open` : undefined, attention: openTasks > 0 },
    { value: "notes", label: "Notes", badge: count(pastoral.notes.length) },
    { value: "prayers", label: "Prayer", badge: count(prayerMatches.length) },
    { value: "giving", label: "Giving", badge: count(commitments.length) },
  ];

  // Only filled-in fields are shown; a wall of dashes hides what's there.
  const personal = filled([
    ["Born", member.dob && `${fmtDate(member.dob)} (age ${age(member.dob)})`],
    ["Gender", member.gender && humanize(member.gender)],
    ["Marital status", member.maritalStatus && humanize(member.maritalStatus)],
    ["Occupation", member.occupation],
  ]);
  const milestones = (
    [
      ["Saved", member.salvationDate],
      ["Baptised", member.baptismDate],
      ["Married", member.weddingAnniversary],
      ["Joined PHANET", member.joinDate],
    ] satisfies [string, Date | null][]
  )
    .flatMap(([label, date]) => (date ? [{ label, date }] : []))
    .sort((a, b) => +a.date - +b.date);
  const p = member.phanetProfile;
  const phanetGroups = p
    ? (
        [
          [
            "Chapter",
            filled([
              ["Chapter", fmtEnum(p.regionalChapter)],
              ["Life stage", fmtEnum(p.lifeStage)],
              ["Professional track", fmtEnum(p.professionalTrack)],
              ["Organisation", p.organizationName],
              ["Department", p.departmentText],
              ["National role", p.nationalRole],
            ]),
          ],
          [
            "Tertiary",
            filled([
              ["Institution", p.tertiaryInstitution],
              ["Programme", p.tertiaryProgramme],
              ["Year", p.tertiaryYear],
              ["Residence", p.tertiaryResidence],
              ["Chapter role", fmtEnum(p.tertiaryChapterRole)],
              ["Executive role", p.tertiaryExecutiveRole],
            ]),
          ],
          [
            "Senior high",
            filled([
              ["School", p.shsName],
              ["Programme", p.shsProgramme],
              ["Year", p.shsYear],
              ["Chapter role", fmtEnum(p.shsChapterRole)],
              ["Executive role", p.shsExecutiveRole],
            ]),
          ],
          [
            "Other",
            filled([
              ["Overseas programme", p.overseasProgramme],
              ["Campus ministry", p.campusMinistryInvolvement],
              [
                "Emergency contact",
                [p.emergencyContactName, p.emergencyContactPhone].filter(Boolean).join(" · "),
              ],
            ]),
          ],
        ] as const
      ).filter(([, rows]) => rows.length > 0)
    : [];
  const address = [
    member.addressLine,
    member.city,
    member.regionRef?.name ?? member.region,
    member.countryRef?.name ?? member.country,
  ]
    .filter(Boolean)
    .join(", ");
  const waDigits = member.whatsapp?.replace(/\D/g, "");

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href="/admin/members"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Members
        </Link>

        <div aria-hidden className="h-24 rounded-xl bg-midnight-green sm:h-32" />

        <div className="flex flex-wrap items-start gap-x-5 gap-y-4 px-1">
          <Avatar className="relative z-10 -mt-14 size-24 shrink-0 shadow-sm ring-4 ring-background sm:-mt-16">
            {member.photoUrl ? <AvatarImage src={member.photoUrl} alt={member.fullName} /> : null}
            <AvatarFallback className="bg-mikado-yellow text-2xl font-semibold text-midnight-green">
              {initials(member.fullName)}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-[1_1_16rem] space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">{name}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {member.preferredName && <span>{member.fullName}</span>}
              {member.joinDate && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" />
                  Joined {fmtDate(member.joinDate)}
                </span>
              )}
              {member.household && (
                <Link
                  href={`/admin/members/households?open=${member.household.id}`}
                  className="inline-flex items-center gap-1.5 underline-offset-4 hover:text-foreground hover:underline"
                >
                  <Home className="h-4 w-4" />
                  {member.household.name}
                </Link>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={member.status} />
              {member.units.map((u) => (
                <Badge key={u.unitId} variant="secondary">
                  {u.unit.name}
                </Badge>
              ))}
              {member.tags.map((t) => (
                <Badge key={t.tagId} variant="outline">
                  {t.tag.label}
                </Badge>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-start gap-2">
            {canEdit && (
              <Button asChild variant="outline">
                <Link href={`/admin/members/${member.id}/edit`}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Edit
                </Link>
              </Button>
            )}
            <MemberActions
              memberId={member.id}
              status={member.status}
              email={member.email}
              userId={member.userId}
              invite={
                invite
                  ? {
                      email: invite.email,
                      expiresAt: invite.expiresAt.toISOString(),
                      consumedAt: invite.consumedAt?.toISOString() ?? null,
                    }
                  : null
              }
            />
          </div>
        </div>
      </div>

      {duplicates.length > 0 && (
        <DuplicateMembers memberId={member.id} memberName={member.fullName} rows={duplicates} />
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <EventTabs tabs={tabs}>
          <TabsContent value="profile" className="space-y-6">
            {member.bio && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">About</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed whitespace-pre-line">{member.bio}</p>
                </CardContent>
              </Card>
            )}

            {(personal.length > 0 || milestones.length > 0) && (
              <div className="grid gap-6 md:grid-cols-2">
                {personal.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Personal</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <Fields rows={personal} />
                    </CardContent>
                  </Card>
                )}
                {milestones.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Journey</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ol className="space-y-4 border-l border-border pl-5">
                        {milestones.map(({ label, date }) => (
                          <li key={label} className="relative">
                            <span
                              aria-hidden
                              className="absolute top-1.5 -left-[1.5625rem] size-2.5 rounded-full bg-primary ring-4 ring-card"
                            />
                            <p className="text-sm font-medium">{label}</p>
                            <p className="text-xs text-muted-foreground">{fmtDate(date)}</p>
                          </li>
                        ))}
                      </ol>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {phanetGroups.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-baseline justify-between gap-4">
                  <CardTitle className="text-base">PHANET profile</CardTitle>
                  {p?.formSubmittedAt && (
                    <span className="text-xs text-muted-foreground">Submitted {fmtDate(p.formSubmittedAt)}</span>
                  )}
                </CardHeader>
                <CardContent className="grid gap-x-10 gap-y-6 md:grid-cols-2">
                  {phanetGroups.map(([title, rows]) => (
                    <section key={title} className="space-y-3">
                      <h3 className="text-xs font-medium tracking-wider text-muted-foreground uppercase">{title}</h3>
                      <Fields rows={rows} />
                    </section>
                  ))}
                </CardContent>
              </Card>
            )}

            {!member.bio && !personal.length && !milestones.length && !phanetGroups.length && (
              <div className="rounded-xl border border-dashed p-10 text-center">
                <p className="text-sm text-muted-foreground">No profile details on file yet.</p>
                {canEdit && (
                  <Button asChild variant="link" className="mt-1">
                    <Link href={`/admin/members/${member.id}/edit`}>Add details</Link>
                  </Button>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="visitations">
            <PastoralCareTabs section="visitations" {...pastoralProps} />
          </TabsContent>
          <TabsContent value="tasks">
            <PastoralCareTabs section="tasks" {...pastoralProps} />
          </TabsContent>
          <TabsContent value="notes">
            <PastoralCareTabs section="notes" {...pastoralProps} />
          </TabsContent>
          <TabsContent value="prayers">
            <PastoralCareTabs section="prayers" {...pastoralProps} />
          </TabsContent>

          <TabsContent value="giving">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Giving history</CardTitle>
              </CardHeader>
              <CardContent>
                {commitments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {!canSeeGiving
                      ? "Giving records need finance access."
                      : matchEmail
                        ? "No commitments on file matching this member's email."
                        : "Add an email to surface giving history."}
                  </p>
                ) : (
                  <ul className="-mx-2 divide-y divide-border/60">
                    {commitments.map((c) => (
                      <li key={c.id}>
                        <Link
                          href={`/admin/projects/${c.projectId}/commitments`}
                          className="flex items-center justify-between gap-4 rounded-md px-2 py-3 hover:bg-muted/50"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="truncate text-sm font-medium">{c.project.title}</p>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              {fmtDate(c.createdAt)}
                              <StatusBadge status={c.status} />
                            </div>
                          </div>
                          <p className="font-mono text-sm font-semibold tabular-nums">
                            GH₵ {Number(c.confirmedAmount ?? c.amountCommitted).toLocaleString()}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </EventTabs>

        <aside className="space-y-6 lg:sticky lg:top-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Contact</CardTitle>
            </CardHeader>
            <CardContent>
              {member.contactHidden ? (
                <p className="text-sm text-muted-foreground">
                  Hidden. Your role doesn&apos;t include contact details.
                </p>
              ) : (
                <ul className="space-y-3 text-sm">
                  <ContactLine icon={Mail} href={member.email && `mailto:${member.email}`} empty="No email">
                    {member.email}
                  </ContactLine>
                  <ContactLine icon={Phone} href={member.phone && `tel:${member.phone}`} empty="No phone">
                    {member.phone}
                  </ContactLine>
                  <ContactLine icon={MessageCircle} href={waDigits && `https://wa.me/${waDigits}`} empty="No WhatsApp">
                    {member.whatsapp}
                  </ContactLine>
                  <ContactLine icon={MapPin} empty="No address">
                    {address}
                  </ContactLine>
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Household</CardTitle>
            </CardHeader>
            <CardContent>
              {member.household ? (
                <Link
                  href={`/admin/members/households?open=${member.household.id}`}
                  className="flex items-center justify-between gap-2 text-sm font-medium underline-offset-4 hover:underline"
                >
                  {member.household.name}
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </Link>
              ) : (
                <p className="text-sm text-muted-foreground">Not in a household.</p>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

/** Look-alike records this admin may see; merge is offered only where they could also edit and delete. */
async function loadDuplicates(memberId: string, canEditThis: boolean): Promise<DuplicateRow[]> {
  const found = await findLikelyDuplicates(memberId);
  if (!found.length) return [];
  const others = await prisma.member.findMany({
    where: { id: { in: found.map((f) => f.id) } },
    select: { id: true, fullName: true, status: true, userId: true, createdAt: true, units: { select: { unitId: true } } },
  });
  const rows = await Promise.all(
    others.map(async (o) => {
      const policy = { userId: o.userId, unitIds: o.units.map((u) => u.unitId) };
      if (!(await can("read", "Member", policy))) return null;
      const canMerge =
        canEditThis && (await can("delete", "Member", policy)) && (await can("read", "MemberContact", policy));
      return {
        id: o.id,
        name: o.fullName,
        status: o.status,
        hasLogin: !!o.userId,
        createdAt: o.createdAt.toISOString(),
        reasons: found.find((f) => f.id === o.id)!.reasons,
        canMerge,
      };
    }),
  );
  return rows.filter((r) => r !== null);
}

async function getPrayerMatchesForMember(member: NonNullable<Awaited<ReturnType<typeof getMemberById>>>) {
  const emails = member.email ? [member.email.toLowerCase()] : [];
  const phones = normalizedPhoneVariants(member.phone);
  const contactFilters = [
    ...emails.map((email) => ({ email })),
    ...phones.map((phone) => ({ phone })),
  ];

  const nameFilters = [member.fullName, member.preferredName]
    .filter(Boolean)
    .map((name) => ({
      email: null,
      phone: null,
      name: { equals: name as string, mode: "insensitive" as const },
    }));

  const [contactMatches, nameMatches] = await Promise.all([
    contactFilters.length
      ? prisma.prayerRequest.findMany({
          where: { OR: contactFilters },
          orderBy: { createdAt: "desc" },
          take: 20,
        })
      : [],
    nameFilters.length
      ? prisma.prayerRequest.findMany({
          where: { OR: nameFilters },
          orderBy: { createdAt: "desc" },
          take: 20,
        })
      : [],
  ]);

  const seen = new Set<string>();
  return [...contactMatches, ...nameMatches]
    .filter((prayer) => {
      if (seen.has(prayer.id)) return false;
      seen.add(prayer.id);
      return true;
    })
    .map((prayer) => ({
      id: prayer.id,
      content: prayer.content,
      name: prayer.name,
      email: prayer.email,
      phone: prayer.phone,
      status: prayer.status,
      createdAt: prayer.createdAt.toISOString(),
      matchType: contactMatches.some((match) => match.id === prayer.id)
        ? ("contact" as const)
        : ("name" as const),
    }));
}

function Fields({ rows }: { rows: readonly FieldRow[] }) {
  return (
    <dl className="divide-y divide-border/60 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[minmax(6rem,40%)_1fr] gap-4 py-2.5 first:pt-0 last:pb-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ContactLine({
  icon: Icon,
  href,
  empty,
  children,
}: {
  icon: LucideIcon;
  href?: string | null | false;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      {!children ? (
        <span className="text-muted-foreground">{empty}</span>
      ) : href ? (
        <a
          href={href}
          target={href.startsWith("http") ? "_blank" : undefined}
          rel="noopener noreferrer"
          className="min-w-0 break-all underline-offset-4 hover:underline"
        >
          {children}
        </a>
      ) : (
        <span className="min-w-0 break-words">{children}</span>
      )}
    </li>
  );
}
