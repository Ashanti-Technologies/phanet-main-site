"use client";

import { Pencil } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/app/components/ui/sheet";
import { StatusBadge } from "@/app/admin/_components/status-badge";
import type { TemplateRow } from "../../_components/message-tables";
import { CHANNEL_LABEL, MessagePreview, bareEmail } from "../../_components/message-preview";
import { TemplateForm } from "./template-form";

/** One template's full wording, opened from a table row; `editing` swaps in the form. */
export function TemplateSheet({
  row,
  isNew,
  canEdit,
  editing,
  onEdit,
  onClose,
}: {
  row: TemplateRow | null;
  isNew?: boolean;
  canEdit: boolean;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onClose: () => void;
}) {
  const notSetUp = row?.status === "Not set up";
  return (
    <Sheet open={!!row} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-xl">
        {row && (
          <>
            <SheetHeader className="border-b pr-10">
              <SheetTitle>{row.name}</SheetTitle>
              <SheetDescription>{row.description ?? "A message you can start from in Compose."}</SheetDescription>
              {!isNew && (
                <p className="flex flex-wrap items-center gap-2 pt-1 text-sm text-muted-foreground">
                  {row.type} · {CHANNEL_LABEL[row.channel]}
                  {notSetUp && <StatusBadge status="NOT_SET_UP" label="Not set up, not sending" tone="warning" />}
                </p>
              )}
            </SheetHeader>

            <div className="flex-1 overflow-y-auto p-4">
              {editing ? (
                <TemplateForm
                  key={row.id}
                  initial={{
                    id: row.templateId,
                    name: isNew ? "" : (row.systemName ?? row.name),
                    channel: row.channel,
                    subject: row.subject,
                    body: row.body,
                  }}
                  system={row.system}
                  onDone={() => onEdit(false)}
                />
              ) : (
                <div className="space-y-5">
                  {notSetUp ? (
                    <p className="text-sm text-muted-foreground">
                      This message has no wording yet, so the site skips it.{" "}
                      {canEdit ? "Set it up to start sending." : "Someone who can edit templates needs to set it up."}
                    </p>
                  ) : row.channel === "EMAIL" ? (
                    <div className="space-y-2">
                      <MessagePreview
                        channel="EMAIL"
                        subject={row.subject}
                        html={row.previewHtml ?? bareEmail(row.body)}
                      />
                      <details className="text-xs">
                        <summary className="cursor-pointer text-muted-foreground">Wording as saved</summary>
                        <pre className="mt-1.5 whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-mono">
                          {row.body}
                        </pre>
                      </details>
                    </div>
                  ) : (
                    <MessagePreview channel="SMS" text={row.body} />
                  )}
                  {row.variables.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-muted-foreground">Filled in for each person</p>
                      <div className="flex flex-wrap gap-1">
                        {row.variables.map((v) => (
                          <code key={v} className="rounded bg-muted px-1.5 py-0.5 text-xs">{`{{${v}}}`}</code>
                        ))}
                      </div>
                    </div>
                  )}
                  {canEdit && (
                    <Button size="sm" onClick={() => onEdit(true)}>
                      <Pencil className="mr-1.5 h-4 w-4" />
                      {notSetUp ? "Set up" : "Edit"}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
