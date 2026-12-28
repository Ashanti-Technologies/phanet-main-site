"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MoreHorizontal } from "lucide-react";
import { updatePrayerRequest, type PrayerStatus } from "@/actions/prayer-requests";
import { Button } from "@/app/components/ui/button";
import { Textarea } from "@/app/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/app/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/app/components/ui/dropdown-menu";
import { DataTable } from "@/app/components/data-table/data-table";
import { columnHelper } from "@/app/components/data-table/features";
import { ErrorBox, Field, errorText } from "@/app/admin/_components/form-bits";
import { formatDateTime, relTime } from "@/lib/format";

type PrayerRequest = {
  id: string;
  content: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  status: PrayerStatus;
  adminNote: string | null;
  createdAt: string;
};

const MOVE_LABEL: Record<PrayerStatus, string> = {
  NEW: "Move back to New",
  IN_PRAYER: "Start praying",
  PRAYED: "Mark prayed",
  ARCHIVED: "Archive",
};

/** The obvious next step from each status; the rest sit in the row menu. */
const NEXT: Record<PrayerStatus, PrayerStatus> = {
  NEW: "IN_PRAYER",
  IN_PRAYER: "PRAYED",
  PRAYED: "ARCHIVED",
  ARCHIVED: "NEW",
};

const LONG = 280;

function RequestText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG;
  return (
    <p className="whitespace-pre-wrap text-sm leading-6">
      {long && !open ? `${text.slice(0, LONG).trimEnd()}… ` : text}
      {long && (
        <button
          type="button"
          className="ml-1 text-sm font-medium text-primary hover:underline"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </p>
  );
}

/** One row's buttons, with its own pending and error state and its note dialog. */
function RowActions({ p }: { p: PrayerRequest }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const who = p.name || "anonymous";
  const next = NEXT[p.status];
  const others = (Object.keys(MOVE_LABEL) as PrayerStatus[]).filter((s) => s !== p.status && s !== next);

  async function move(status: PrayerStatus) {
    setBusy(true);
    setError(null);
    try {
      await updatePrayerRequest({ id: p.id, status });
      router.refresh();
    } catch (err) {
      setError(errorText(err, "That didn't save. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function saveNote() {
    setBusy(true);
    setNoteError(null);
    try {
      await updatePrayerRequest({ id: p.id, adminNote: note });
      setNoteOpen(false);
      router.refresh();
    } catch (err) {
      setNoteError(errorText(err, "The note didn't save. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-end gap-1">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => move(next)}>
          {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
          {MOVE_LABEL[next]}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`More for ${who}'s request`}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => {
                setNote(p.adminNote ?? "");
                setNoteError(null);
                setNoteOpen(true);
              }}
            >
              {p.adminNote ? "Edit note" : "Add note"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {others.map((s) => (
              <DropdownMenuItem key={s} onSelect={() => move(s)}>
                {MOVE_LABEL[s]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {error && (
        <p role="alert" className="text-right text-sm text-destructive">
          {error}
        </p>
      )}

      <Dialog open={noteOpen} onOpenChange={(open) => !busy && setNoteOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Note on {who}&apos;s request</DialogTitle>
            <DialogDescription>Only admins see this. The person who asked for prayer never does.</DialogDescription>
          </DialogHeader>
          <Field label="Note">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} autoFocus />
          </Field>
          <ErrorBox error={noteError} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNoteOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={saveNote} disabled={busy}>
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Save note
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const col = columnHelper<PrayerRequest & { canUpdate: boolean }>();

// Module-level: columns rebuilt on every render would remount each cell and drop its state.
const columns = col.columns([
  col.accessor("content", {
    id: "request",
    header: "Request",
    enableSorting: false,
    enableHiding: false,
    cell: ({ row }) => {
      const p = row.original;
      return (
        <div className="min-w-56 max-w-3xl space-y-1.5 whitespace-normal py-1">
          <p className="text-sm">
            <span className="font-medium">{p.name || "Anonymous"}</span>
            {p.phone && (
              <>
                {" · "}
                <a href={`tel:${p.phone}`} className="text-muted-foreground hover:underline">
                  {p.phone}
                </a>
              </>
            )}
            {p.email && (
              <>
                {" · "}
                <a href={`mailto:${p.email}`} className="text-muted-foreground hover:underline">
                  {p.email}
                </a>
              </>
            )}
          </p>
          <RequestText text={p.content} />
          {p.adminNote && (
            <p className="whitespace-pre-wrap border-l-2 pl-3 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Note:</span> {p.adminNote}
            </p>
          )}
        </div>
      );
    },
  }),
  col.accessor("createdAt", {
    id: "received",
    header: "Received",
    enableSorting: false,
    cell: ({ row }) => (
      // Relative to now, so the server's text can be a minute behind the browser's.
      <span className="whitespace-nowrap text-sm text-muted-foreground" title={formatDateTime(row.original.createdAt)} suppressHydrationWarning>
        {relTime(row.original.createdAt)}
      </span>
    ),
  }),
  col.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => (row.original.canUpdate ? <RowActions p={row.original} /> : null),
  }),
]);

export function PrayerRequestsTable({
  items,
  total,
  canUpdate,
}: {
  items: PrayerRequest[];
  total: number;
  canUpdate: boolean;
}) {
  return (
    <DataTable
      columns={columns}
      data={items.map((p) => ({ ...p, canUpdate }))}
      rowCount={total}
      searchPlaceholder="Search requests…"
      emptyMessage="Nothing in this tab. Requests arrive from the website prayer form and from Elim."
    />
  );
}
