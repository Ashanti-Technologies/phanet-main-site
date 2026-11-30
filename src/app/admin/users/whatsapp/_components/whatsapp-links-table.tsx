"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { revokeWhatsAppLink } from "@/actions/ask";
import { Button } from "@/app/components/ui/button";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper } from "@/app/components/data-table/features";

type Link = { id: string; name: string; email: string; number: string; linked: string; expires: string };

const col = columnHelper<Link>();

function RevokeButton({ waId }: { waId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={(e) => {
        e.stopPropagation();
        start(async () => {
          await revokeWhatsAppLink(waId);
          router.refresh();
        });
      }}
    >
      Revoke
    </Button>
  );
}

export function WhatsAppLinksTable({ links, previewing }: { links: Link[]; previewing: boolean }) {
  const columns = col.columns([
    col.accessor("name", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Admin" />,
      cell: ({ row }) => (
        <span>
          <span className="font-medium">{row.original.name}</span>
          <span className="block text-xs text-muted-foreground">{row.original.email}</span>
        </span>
      ),
      enableHiding: false,
    }),
    col.accessor("number", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Number" />,
      enableSorting: false,
    }),
    col.accessor("linked", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Linked" />,
      enableSorting: false,
    }),
    col.accessor("expires", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Expires" />,
      enableSorting: false,
    }),
    col.display({
      id: "actions",
      cell: ({ row }) => <div className="text-right">{!previewing && <RevokeButton waId={row.original.id} />}</div>,
    }),
  ]);

  return (
    <DataTable
      columns={columns}
      data={links}
      searchPlaceholder="Search admins…"
      emptyMessage="No admins have linked WhatsApp."
    />
  );
}
