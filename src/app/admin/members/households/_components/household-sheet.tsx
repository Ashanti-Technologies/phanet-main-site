"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2, Users, X } from "lucide-react";
import {
  assignMemberToHousehold,
  deleteHousehold,
  searchMembersForHousehold,
} from "@/actions/households";
import type { HouseholdMember, HouseholdRow } from "@/lib/households";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/app/components/ui/avatar";
import { Button } from "@/app/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/app/components/ui/sheet";
import { ConfirmDelete } from "@/app/components/confirm-delete";
import { StatusBadge } from "@/app/admin/_components/status-badge";
import { MemberPicker } from "@/app/admin/_components/member-picker";
import { HouseholdForm } from "./household-form";

export const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const initials = (name: string) =>
  name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";

const age = (dob: Date | null) => {
  if (!dob) return null;
  const now = new Date();
  const years = now.getFullYear() - dob.getFullYear();
  const beforeBirthday =
    now.getMonth() < dob.getMonth() || (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate());
  return years - (beforeBirthday ? 1 : 0);
};

export function MemberAvatar({ member, className }: { member: HouseholdMember; className?: string }) {
  return (
    <Avatar className={cn("h-9 w-9", className)}>
      {member.photoUrl ? <AvatarImage src={member.photoUrl} alt={member.fullName} /> : null}
      <AvatarFallback className="bg-muted text-xs text-muted-foreground">{initials(member.fullName)}</AvatarFallback>
    </Avatar>
  );
}

type Candidate = Awaited<ReturnType<typeof searchMembersForHousehold>>[number];

/** One household: details, members (add/remove) and delete. `selectedId` "new" creates one. */
export function HouseholdSheet({
  selectedId,
  row,
  onSelect,
  canEdit,
  canDelete,
  canAssign,
}: {
  selectedId: string | null;
  row: HouseholdRow | null;
  /** Switch household (a newly created one), or null to close. */
  onSelect: (id: string | null) => void;
  canEdit: boolean;
  canDelete: boolean;
  canAssign: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const creating = selectedId === "new";

  function assign(memberId: string, householdId: string | null) {
    setError(null);
    startTransition(async () => {
      try {
        await assignMemberToHousehold(memberId, householdId);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't update the household");
      }
    });
  }

  return (
    <Sheet
      open={creating || !!row}
      onOpenChange={(open) => {
        if (!open) {
          setError(null);
          onSelect(null);
        }
      }}
    >
      <SheetContent className="w-full gap-0 sm:max-w-md">
        {creating ? (
          <>
            <SheetHeader className="border-b pr-10">
              <SheetTitle>New household</SheetTitle>
              <SheetDescription>Add members once it&apos;s created.</SheetDescription>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto p-4">
              <HouseholdForm
                initial={{ name: "", addressLine: "", city: "", region: "", notes: "" }}
                onSaved={onSelect}
              />
            </div>
          </>
        ) : row ? (
          <>
            <SheetHeader className="border-b pr-10">
              <SheetTitle>{row.name}</SheetTitle>
              <SheetDescription>
                {row.memberCount} member{row.memberCount === 1 ? "" : "s"} · created {fmtDate(row.createdAt)}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-6 overflow-y-auto p-4">
              <Section title="Details">
                <div className="p-3">
                  <HouseholdForm
                    key={row.id}
                    readOnly={!canEdit}
                    onSaved={() => {}}
                    initial={{
                      id: row.id,
                      name: row.name,
                      addressLine: row.addressLine ?? "",
                      city: row.city ?? "",
                      region: row.region ?? "",
                      notes: row.notes ?? "",
                    }}
                  />
                </div>
              </Section>

              <Section title={`Members (${row.memberCount})`}>
                {row.members.length === 0 && (
                  <p className="px-3 py-4 text-sm text-muted-foreground">No members yet.</p>
                )}
                {row.members.map((m) => (
                  <MemberItem
                    key={m.id}
                    member={m}
                    onRemove={canAssign ? () => assign(m.id, null) : undefined}
                    disabled={pending}
                  />
                ))}
                {canAssign && (
                  <div className="p-3">
                    <MemberPicker<Candidate>
                      key={row.memberCount}
                      value={null}
                      search={searchMembersForHousehold}
                      placeholder="Add a member…"
                      onChange={(m) => m && m.householdId !== row.id && assign(m.id, row.id)}
                    />
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      Someone already in another household moves here.
                    </p>
                  </div>
                )}
              </Section>

              {error && (
                <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>

            <div className="flex gap-2 border-t p-4">
              <Button asChild variant="outline" className="flex-1">
                <Link href={`/admin/members?householdId=${row.id}`}>
                  <Users className="mr-2 h-4 w-4" /> Open in directory
                </Link>
              </Button>
              {canDelete && (
                <ConfirmDelete
                  trigger={
                    <Button variant="outline" size="icon" aria-label={`Delete ${row.name}`}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  }
                  title={`Delete the ${row.name} household?`}
                  description="Its members are kept but become unassigned."
                  confirmLabel="Delete household"
                  onConfirm={async () => {
                    await deleteHousehold(row.id);
                    onSelect(null);
                    router.refresh();
                  }}
                />
              )}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function MemberItem({
  member: m,
  onRemove,
  disabled,
}: {
  member: HouseholdMember;
  onRemove?: () => void;
  disabled: boolean;
}) {
  const years = age(m.dob);
  const contact = [m.phone, m.whatsapp && m.whatsapp !== m.phone ? `WhatsApp ${m.whatsapp}` : null, m.email].filter(
    Boolean,
  );
  return (
    <div className="flex items-start gap-3 px-3 py-2.5">
      <MemberAvatar member={m} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/members/${m.id}`} className="truncate text-sm font-medium hover:underline">
            {m.preferredName || m.fullName}
          </Link>
          <StatusBadge status={m.status} />
        </div>
        <p className="text-xs text-muted-foreground">
          {[years !== null ? `${years} yrs` : null, ...m.units].filter(Boolean).join(" · ") || "—"}
        </p>
        <p className="break-words text-xs text-muted-foreground">
          {m.contactHidden ? <em>Contact hidden</em> : contact.join(" · ") || "No contact details"}
        </p>
      </div>
      {onRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          disabled={disabled}
          aria-label={`Remove ${m.fullName} from household`}
          onClick={onRemove}
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      <div className="divide-y rounded-md border">{children}</div>
    </section>
  );
}
