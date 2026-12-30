"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EditAttendance } from "@/app/admin/check-in/_components/edit-attendance";
import { Button } from "@/app/components/ui/button";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper, facetFilterFn } from "@/app/components/data-table/features";
import { clock, dayLabel } from "@/lib/check-in-window";

/** One person in the Attendance tab's lists. No contact details. */
export type AttendanceRow = {
  id: string;
  name: string;
  booking: "In person" | "Online" | "No booking";
  ageGroup: string;
  /** ISO time they reached the event; null = only seen at a session */
  arrivedAt: string | null;
  /** Labels of the sessions they checked in to */
  sessions: string[];
  /** ISO day from their booking */
  saidArrival: string | null;
};

const col = columnHelper<AttendanceRow>();
/** Session filter option for people who checked in on arrival */
const ARRIVAL = "Arrival";
const none = <span className="text-muted-foreground">—</span>;
const options = (values: string[]) => [...new Set(values.filter(Boolean))].map((v) => ({ value: v, label: v }));

const name = col.accessor("name", {
  header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
  cell: ({ getValue }) => <span className="font-medium">{getValue()}</span>,
  enableHiding: false,
});
const ageGroup = col.accessor("ageGroup", {
  header: ({ column }) => <DataTableColumnHeader column={column} title="Age" />,
  cell: ({ getValue }) => getValue() || none,
  filterFn: facetFilterFn,
});
const saidArrival = col.accessor((r) => r.saidArrival ?? "", {
  id: "saidArrival",
  header: ({ column }) => <DataTableColumnHeader column={column} title="Said they'd arrive" />,
  cell: ({ getValue }) => (getValue() ? dayLabel(getValue()) : <span className="text-muted-foreground">Not given</span>),
  filterFn: facetFilterFn,
});

const seenColumns = col.columns([
  name,
  col.accessor((r) => r.arrivedAt ?? "", {
    id: "arrivedAt",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Arrived" />,
    cell: ({ getValue }) => (getValue() ? `${dayLabel(getValue())}, ${clock(getValue())}` : none),
  }),
  col.accessor("booking", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Booking" />,
    filterFn: facetFilterFn,
  }),
  ageGroup,
  col.accessor((r) => [...(r.arrivedAt ? [ARRIVAL] : []), ...r.sessions], {
    id: "sessions",
    header: "Sessions",
    cell: ({ row }) =>
      row.original.sessions.length ? (
        <span title={row.original.sessions.join("\n")} className="font-mono tabular-nums">
          {row.original.sessions.length}
        </span>
      ) : (
        none
      ),
    filterFn: facetFilterFn,
    enableSorting: false,
  }),
]);

/** An Edit button per row, with the dialog it opens. Nothing without `eventId` (may not check people in). */
function useEditing(eventId: string | null) {
  const router = useRouter();
  const [person, setPerson] = useState<AttendanceRow | null>(null);
  const columns = eventId
    ? col.columns([
        col.display({
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          cell: ({ row }) => (
            <div className="text-right">
              <Button size="sm" variant="outline" aria-label={`Edit check-ins for ${row.original.name}`} onClick={() => setPerson(row.original)}>
                Edit
              </Button>
            </div>
          ),
        }),
      ])
    : [];
  const dialog = eventId && person && (
    <EditAttendance
      eventId={eventId}
      person={person}
      onClose={(changed) => {
        setPerson(null);
        if (changed) router.refresh();
      }}
    />
  );
  return { columns, dialog };
}

type TableProps = {
  rows: AttendanceRow[];
  /** Set when they may check people in, so they can correct it too */
  editIn: string | null;
};

/** Everyone checked in at the event at least once, with or without a booking. */
export function CheckedInTable({ rows, sessions, editIn }: TableProps & { /** Every session's label, in order */ sessions: string[] }) {
  const { columns, dialog } = useEditing(editIn);
  return (
    <>
      <DataTable
        columns={[...seenColumns, ...columns]}
        data={rows}
        searchPlaceholder="Search names…"
        emptyMessage="No one has checked in yet."
        filters={[
          { id: "booking", title: "Booking", options: options(rows.map((r) => r.booking)) },
          { id: "ageGroup", title: "Age", options: options(rows.map((r) => r.ageGroup)) },
          { id: "sessions", title: "Session", options: options([ARRIVAL, ...sessions]) },
        ]}
      />
      {dialog}
    </>
  );
}

const unseenColumns = col.columns([name, saidArrival, ageGroup]);

/** Booked to come in person, with no check-in recorded anywhere at the event. */
export function NotCheckedInTable({ rows, editIn }: TableProps) {
  const { columns, dialog } = useEditing(editIn);
  const days = [...new Set(rows.map((r) => r.saidArrival ?? ""))].sort();
  return (
    <>
      <DataTable
        columns={[...unseenColumns, ...columns]}
        data={rows}
        searchPlaceholder="Search names…"
        emptyMessage="Everyone booked to come in person has checked in."
        filters={[
          { id: "saidArrival", title: "Said they'd arrive", options: days.map((d) => ({ value: d, label: d ? dayLabel(d) : "Not given" })) },
          { id: "ageGroup", title: "Age", options: options(rows.map((r) => r.ageGroup)) },
        ]}
      />
      {dialog}
    </>
  );
}
