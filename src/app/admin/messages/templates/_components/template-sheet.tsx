"use client";

import { Pencil } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/app/components/ui/sheet";
import type { TemplateRow } from "../../_components/message-tables";
import { TemplateForm } from "./template-form";

/** One template's full wording, opened from a table row; `editing` swaps in the form. */
export function TemplateSheet({
  row,
  editing,
  onEdit,
  onClose,
}: {
  row: TemplateRow | null;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!row} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-xl">
        {row && (
          <>
            <SheetHeader className="border-b pr-10">
              <SheetTitle>{row.name}</SheetTitle>
              <SheetDescription>{row.description ?? "Custom template for bulk messages."}</SheetDescription>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Badge variant={row.type === "Automatic" ? "default" : "outline"}>{row.type}</Badge>
                <Badge variant="outline">{row.channel}</Badge>
                {row.status && <Badge variant="secondary">{row.status}</Badge>}
              </div>
            </SheetHeader>

            <div className="flex-1 overflow-y-auto p-4">
              {editing ? (
                <TemplateForm
                  key={row.id}
                  initial={{
                    id: row.templateId,
                    name: row.systemName ?? row.name,
                    channel: row.channel,
                    subject: row.subject,
                    body: row.body,
                  }}
                  system={row.system}
                  onDone={() => onEdit(false)}
                />
              ) : (
                <div className="space-y-5">
                  {row.status === "Not set up" ? (
                    <p className="text-sm text-muted-foreground">
                      No wording yet, so nothing is sent. Set it up to start sending.
                    </p>
                  ) : (
                    <>
                      {row.channel === "EMAIL" && (
                        <Field label="Subject">
                          <p className="text-sm">{row.subject || "—"}</p>
                        </Field>
                      )}
                      {row.channel === "EMAIL" ? (
                        <Field label="Preview">
                          {/* Empty sandbox: no scripts, forms or navigation from template HTML. */}
                          <iframe
                            title={`${row.name} preview`}
                            sandbox=""
                            srcDoc={
                              row.previewHtml ??
                              `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:16px;font:14px/1.5 system-ui,sans-serif;color:#111;background:#fff">${row.body}</body>`
                            }
                            className="h-96 w-full rounded-md border bg-white"
                          />
                          <details className="text-xs">
                            <summary className="cursor-pointer text-muted-foreground">HTML source</summary>
                            <pre className="mt-1.5 whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-mono">
                              {row.body}
                            </pre>
                          </details>
                        </Field>
                      ) : (
                        <Field label="Message">
                          <pre className="whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-mono text-xs">
                            {row.body}
                          </pre>
                        </Field>
                      )}
                    </>
                  )}
                  {row.variables.length > 0 && (
                    <Field label="Variables">
                      <div className="flex flex-wrap gap-1">
                        {row.variables.map((v) => (
                          <code key={v} className="rounded bg-muted px-1.5 py-0.5 text-xs">{`{{${v}}}`}</code>
                        ))}
                      </div>
                    </Field>
                  )}
                  <Button onClick={() => onEdit(true)}>
                    <Pencil className="mr-1.5 h-4 w-4" />
                    {row.status === "Not set up" ? "Set up" : "Edit"}
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}
