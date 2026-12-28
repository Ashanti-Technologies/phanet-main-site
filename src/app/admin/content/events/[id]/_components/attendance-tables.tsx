"use client";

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
  col.accessor("sessions", {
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

/** Everyone checked in at the event at least once, with or without a booking. */
export function CheckedInTable({ rows }: { rows: AttendanceRow[] }) {
  return (
    <DataTable
      columns={seenColumns}
      data={rows}
      searchPlaceholder="Search names…"
      emptyMessage="No one has checked in yet."
      filters={[
        { id: "booking", title: "Booking", options: options(rows.map((r) => r.booking)) },
        { id: "ageGroup", title: "Age", options: options(rows.map((r) => r.ageGroup)) },
        { id: "sessions", title: "Session", options: options(rows.flatMap((r) => r.sessions)) },
      ]}
    />
  );
}

const unseenColumns = col.columns([name, saidArrival, ageGroup]);

/** Booked to come in person, with no check-in recorded anywhere at the event. */
export function NotCheckedInTable({ rows }: { rows: AttendanceRow[] }) {
  const days = [...new Set(rows.map((r) => r.saidArrival ?? ""))].sort();
  return (
    <DataTable
      columns={unseenColumns}
      data={rows}
      searchPlaceholder="Search names…"
      emptyMessage="Everyone booked to come in person has checked in."
      filters={[
        { id: "saidArrival", title: "Said they'd arrive", options: days.map((d) => ({ value: d, label: d ? dayLabel(d) : "Not given" })) },
        { id: "ageGroup", title: "Age", options: options(rows.map((r) => r.ageGroup)) },
      ]}
    />
  );
}
