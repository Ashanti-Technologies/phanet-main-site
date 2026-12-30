"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/app/components/ui/button";
import { setAttendeeCheckIn } from "@/actions/event-registrations";
import { Checkbox } from "@/app/components/ui/checkbox";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper, facetFilterFn } from "@/app/components/data-table/features";
import type { AttendeeRow } from "@/lib/event-registration";
import { clock, dayLabel, isEarly } from "@/lib/check-in-window";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/app/components/animate-ui/components/radix/alert-dialog";
import { EarlyCheckIn } from "@/app/admin/check-in/_components/early-check-in";
import { TONE_TEXT } from "@/app/admin/_components/status-badge";
import { DeleteBookingButton, RecordPaymentDialog } from "./payment-actions";
import { AttendeeSheet } from "./attendee-sheet";
import {
  answerText,
  fieldAnswer,
  type RegistrationField,
} from "@/lib/schemas/event-registration.schema";

type Row = AttendeeRow & {
  /** ISO start of the event */
  eventDate: string;
  checkedInLabel: string;
  paymentLabel: string;
  leadsBooking: boolean;
  /** Everyone on this person's booking (for the delete confirmation). */
  bookingPeople: string[];
};

const col = columnHelper<Row>();

const PAYMENT_LABEL: Record<AttendeeRow["payment"]["state"], string> = {
  free: "No fee",
  unpaid: "Unpaid",
  partial: "Part paid",
  paid: "Paid",
  overpaid: "Overpaid",
};
const PAYMENT_TONE: Record<AttendeeRow["payment"]["state"], string> = {
  free: "text-muted-foreground",
  unpaid: TONE_TEXT.warning,
  partial: TONE_TEXT.warning,
  paid: TONE_TEXT.success,
  overpaid: TONE_TEXT.danger,
};
// Controls inside a clickable row must not also open the sheet.
const stop = (e: React.MouseEvent) => e.stopPropagation();
const cedis = (n: number) => `GH₵${n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Payment is per booking: its first row carries the action (the booker may not be attending).
const feeColumns = [
  col.accessor("tierName", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Price" />,
    cell: ({ row }) =>
      row.original.tierName ? (
        <div>
          <p>{row.original.tierName}</p>
          <p className="text-xs text-muted-foreground tabular-nums">{cedis(row.original.amount ?? 0)}</p>
        </div>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    filterFn: facetFilterFn,
  }),
  col.accessor("paymentLabel", {
    header: "Payment",
    cell: ({ row }) => {
      const { payment, leadsBooking, registrationId, bookedBy } = row.original;
      return (
        <div className="space-y-1">
          <p className={`text-sm font-medium ${PAYMENT_TONE[payment.state]}`}>
            {row.original.paymentLabel}
            {payment.state === "partial" && (
              <span className="font-normal text-muted-foreground"> · {cedis(payment.balance)} owed</span>
            )}
          </p>
          {leadsBooking && payment.balance > 0 && (
            <div onClick={stop} className="w-fit">
            <RecordPaymentDialog registrationId={registrationId} bookedBy={bookedBy} balance={payment.balance} />
            </div>
          )}
        </div>
      );
    },
    filterFn: facetFilterFn,
    enableSorting: false,
  }),
];


function CheckInCell({ row }: { row: Row }) {
  const [isPending, startTransition] = useTransition();
  const [checked, setChecked] = useOptimistic(row.checkedIn);
  const [asking, setAsking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const save = (v: boolean) =>
    startTransition(async () => {
      setChecked(v);
      await setAttendeeCheckIn(row.id, v);
    });
  return (
    <>
      <Checkbox
        aria-label={`Checked in: ${row.name}`}
        checked={checked}
        disabled={isPending}
        onCheckedChange={(v) => {
          if (v !== true) setRemoving(true); // their arrival time goes with it
          else if (isEarly({ date: row.eventDate, isArrival: true }, new Date())) setAsking(true);
          else save(true);
        }}
      />
      <EarlyCheckIn
        open={asking}
        title="This event"
        starts={dayLabel(row.eventDate)}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          save(true);
        }}
      />
      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {row.name}&apos;s arrival?</AlertDialogTitle>
            <AlertDialogDescription>
              {row.checkedInAt && `They're recorded as arriving ${dayLabel(row.checkedInAt)}, ${clock(row.checkedInAt)}. `}
              That time will be lost. To correct it instead, use Edit on the Attendance tab.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setRemoving(false);
                save(false);
              }}
            >
              Remove arrival
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

const baseColumns = [
  // Filterable by "Checked in" / "Not yet"; renders as a checkbox.
  col.accessor("checkedInLabel", {
    header: "In",
    cell: ({ row }) => (
      <div onClick={stop} className="w-fit">
        <CheckInCell row={row.original} />
      </div>
    ),
    filterFn: facetFilterFn,
    enableSorting: false,
  }),
  col.accessor("name", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
    cell: ({ row }) => (
      <div>
        <p className="font-medium">{row.original.name}</p>
        <p className="text-xs text-muted-foreground">
          {row.original.relationship === "Registrant"
            ? row.original.bookedByContact
            : `${row.original.relationship} · booked by ${row.original.bookedBy}`}
        </p>
      </div>
    ),
    enableHiding: false,
  }),
  col.accessor("ageGroup", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Age" />,
    filterFn: facetFilterFn,
  }),
  col.accessor("lifeStage", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Category" />,
    filterFn: facetFilterFn,
  }),
  col.accessor("attendance", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Attending" />,
    cell: ({ getValue }) =>
      getValue() === "Online" ? <span className={`font-medium ${TONE_TEXT.info}`}>Online</span> : getValue(),
    filterFn: facetFilterFn,
  }),
  col.accessor("country", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Location" />,
    cell: ({ row }) => (
      <div>
        <p>{row.original.city || "—"}</p>
        <p className="text-xs text-muted-foreground">
          {[row.original.region, row.original.country].filter(Boolean).join(", ")}
        </p>
      </div>
    ),
    filterFn: facetFilterFn,
  }),
];

/** One column per form field; dropdown fields also get a facet filter. */
const fieldColumn = (f: RegistrationField) =>
  col.accessor((r) => answerText(fieldAnswer(r, f)), {
    id: `f_${f.id}`,
    header: ({ column }) => <DataTableColumnHeader column={column} title={f.label} />,
    cell: ({ getValue }) => (
      <span className="line-clamp-2 max-w-xs" title={getValue()}>
        {getValue()}
      </span>
    ),
    filterFn: facetFilterFn,
  });

const roomColumn = col.accessor("room", {
  header: ({ column }) => <DataTableColumnHeader column={column} title="Room" />,
  cell: ({ row }) =>
    row.original.room || <span className={TONE_TEXT.warning}>Unassigned</span>,
});

/** Delete the whole booking, shown once per booking (on its first person). */
const actionsColumn = col.display({
  id: "actions",
  header: () => <span className="sr-only">Actions</span>,
  cell: ({ row }) =>
    row.original.leadsBooking ? (
      <div className="flex justify-end" onClick={stop}>
        {row.original.bookedByUserId && (
          <Button asChild variant="ghost" size="sm">
            <Link href={`/admin/content/events/${row.original.eventId}/register/${row.original.bookedByUserId}`}>
              Edit
            </Link>
          </Button>
        )}
        <DeleteBookingButton
          registrationId={row.original.registrationId}
          bookedBy={row.original.bookedBy}
          people={row.original.bookingPeople}
          amountPaid={row.original.payment.amountPaid}
        />
      </div>
    ) : null,
  enableSorting: false,
  enableHiding: false,
});

const uniq = (values: string[]) =>
  [...new Set(values.filter(Boolean))].sort().map((v) => ({ value: v, label: v }));

export function AttendeesTable({
  rows,
  fields,
  eventDate,
  showRoom,
  showFees,
  showContact,
}: {
  rows: AttendeeRow[];
  fields: RegistrationField[];
  /** ISO; checking in before this day asks first */
  eventDate: string;
  showRoom: boolean;
  /** Event charges fees (pay at the event / online). */
  showFees: boolean;
  showContact: boolean;
}) {
  // By id, so the sheet follows the row through refreshes.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const seen = new Set<string>();
  const peopleByBooking = new Map<string, string[]>();
  for (const r of rows) peopleByBooking.set(r.registrationId, [...(peopleByBooking.get(r.registrationId) ?? []), r.name]);
  const data: Row[] = rows.map((r) => ({
    ...r,
    eventDate,
    bookingPeople: peopleByBooking.get(r.registrationId) ?? [r.name],
    leadsBooking: !seen.has(r.registrationId) && !!seen.add(r.registrationId),
    checkedInLabel: r.checkedIn ? "Checked in" : "Not yet",
    paymentLabel: PAYMENT_LABEL[r.payment.state],
  }));
  const columns = useMemo(
    () =>
      col.columns([
        ...baseColumns,
        ...(showFees ? feeColumns : []),
        ...fields.map(fieldColumn),
        ...(showRoom ? [roomColumn] : []),
        actionsColumn,
      ]),
    [fields, showRoom, showFees],
  );

  return (
    <>
    <DataTable
      columns={columns}
      data={data}
      onRowClick={(r) => setSelectedId(r.id)}
      searchPlaceholder="Search names and answers…"
      emptyMessage="No one has registered yet."
      filters={[
        { id: "ageGroup", title: "Age", options: uniq(rows.map((r) => r.ageGroup)) },
        { id: "lifeStage", title: "Category", options: uniq(rows.map((r) => r.lifeStage)) },
        ...fields
          .filter((f) => f.type === "select")
          .map((f) => ({
            id: `f_${f.id}`,
            title: f.label,
            options: uniq(rows.map((r) => answerText(fieldAnswer(r, f)))),
          })),
        ...(showFees
          ? [
              { id: "paymentLabel", title: "Payment", options: uniq(data.map((r) => r.paymentLabel)) },
              { id: "tierName", title: "Price", options: uniq(rows.map((r) => r.tierName)) },
            ]
          : []),
        {
          id: "checkedInLabel",
          title: "Check-in",
          options: [
            { value: "Checked in", label: "Checked in" },
            { value: "Not yet", label: "Not yet" },
          ],
        },
      ]}
    />
    <AttendeeSheet
      row={rows.find((r) => r.id === selectedId) ?? null}
      rows={rows}
      fields={fields}
      showFees={showFees}
      showRoom={showRoom}
      showContact={showContact}
      onSelect={setSelectedId}
    />
    </>
  );
}
