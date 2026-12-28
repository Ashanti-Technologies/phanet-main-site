"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { IconBrandWhatsapp } from "@tabler/icons-react";
import { remindMissingDetails } from "@/actions/event-registrations";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/app/components/animate-ui/components/radix/alert-dialog";
import { Button } from "@/app/components/ui/button";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper } from "@/app/components/data-table/features";
import { relTime } from "@/lib/format";
import type { MissingDetailsRow } from "@/lib/missing-details";

const col = columnHelper<MissingDetailsRow>();

/** Confirmed bookings with blanks. Contact fields arrive blank without members.contact. */
export function MissingDetailsTable({
  eventId,
  rows,
  canManage,
  showContact,
}: {
  eventId: string;
  rows: MissingDetailsRow[];
  canManage: boolean;
  showContact: boolean;
}) {
  const columns = useMemo(
    () =>
      col.columns([
        col.accessor("name", {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Booked by" />,
          cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
          enableHiding: false,
        }),
        ...(showContact
          ? [
              col.accessor((r) => [r.email, r.phone].filter(Boolean).join(" · "), {
                id: "contact",
                header: "Contact",
                cell: ({ row }) => (
                  <div className="text-sm">
                    <p>{row.original.phone || "—"}</p>
                    <p className="text-xs text-muted-foreground">{row.original.email}</p>
                  </div>
                ),
                enableSorting: false,
              }),
            ]
          : []),
        col.accessor((r) => r.needs.join(", "), {
          id: "needs",
          header: "Needs",
          cell: ({ row }) => (
            <ul className="space-y-0.5 text-sm whitespace-normal">
              {row.original.needs.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          ),
          enableSorting: false,
        }),
        col.accessor((r) => (r.remindedAt ? new Date(r.remindedAt).getTime() : 0), {
          id: "remindedAt",
          header: ({ column }) => <DataTableColumnHeader column={column} title="Reminded" />,
          cell: ({ row }) =>
            row.original.remindedAt ? (
              relTime(row.original.remindedAt)
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
        }),
        ...(canManage
          ? [
              col.display({
                id: "actions",
                header: () => <span className="sr-only">Actions</span>,
                cell: ({ row }) => (
                  <div className="flex justify-end gap-1">
                    {row.original.userId && (
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/admin/content/events/${eventId}/register/${row.original.userId}`}>Open</Link>
                      </Button>
                    )}
                    {row.original.whatsappUrl && (
                      <Button asChild variant="outline" size="sm">
                        <a href={row.original.whatsappUrl} target="_blank" rel="noopener noreferrer">
                          <IconBrandWhatsapp className="h-3.5 w-3.5" aria-hidden />
                          WhatsApp
                        </a>
                      </Button>
                    )}
                    <RemindOne id={row.original.id} disabled={!row.original.canRemind} />
                  </div>
                ),
                enableSorting: false,
                enableHiding: false,
              }),
            ]
          : []),
      ]),
    [eventId, canManage, showContact],
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-muted-foreground">
          Booked, but with required details missing or an arrival date we corrected. A reminder lists what each person
          needs to fill in, by email and SMS. WhatsApp opens a chat from your own phone.
        </p>
        {canManage && (
          <RemindAll
            ids={rows.filter((r) => r.canRemind).map((r) => r.id)}
            send={remindMissingDetails}
            description="Each gets an email and an SMS listing what's missing on their booking. Anyone reminded in the last day is skipped."
          />
        )}
      </div>
      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="Search names or details…"
        emptyMessage="No booking has missing details."
      />
    </>
  );
}

function RemindOne({ id, disabled }: { id: string; disabled: boolean }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      {message && (
        <span role="status" className="text-xs whitespace-normal text-muted-foreground">
          {message}
        </span>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || isPending}
        title={disabled ? "Reminded in the last day, or registration is closed" : undefined}
        onClick={() =>
          startTransition(async () => {
            const res = await remindMissingDetails(id);
            setMessage(res.success ? "Sent" : res.error);
            if (res.success) router.refresh();
          })
        }
      >
        {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        Remind
      </Button>
    </span>
  );
}

/** Sends one at a time, so a long list can't time out and progress is visible. Also used by the In progress tab. */
export function RemindAll({
  ids,
  send,
  description,
}: {
  ids: string[];
  send: (id: string) => Promise<{ success: boolean }>;
  description: string;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<string | null>(null);

  async function run() {
    const queue = [...ids];
    let sent = 0;
    setResult(null);
    setProgress({ done: 0, total: queue.length });
    try {
      for (const [i, id] of queue.entries()) {
        const res = await send(id);
        if (res.success) sent++;
        setProgress({ done: i + 1, total: queue.length });
      }
      setResult(`Sent ${sent} of ${queue.length}`);
    } catch (err) {
      console.error(err);
      setResult(`Stopped after ${sent} sent. Try again to send the rest.`);
    } finally {
      setProgress(null);
      router.refresh();
    }
  }

  return (
    <div className="flex items-center gap-3">
      <span role="status" className="text-sm text-muted-foreground">
        {progress ? `Sending ${progress.done} of ${progress.total}. Keep this page open.` : result}
      </span>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button type="button" size="sm" disabled={!ids.length || !!progress}>
            {progress ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Remind all ({ids.length})
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remind {ids.length} {ids.length === 1 ? "person" : "people"}?
            </AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={run}>Send reminders</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
