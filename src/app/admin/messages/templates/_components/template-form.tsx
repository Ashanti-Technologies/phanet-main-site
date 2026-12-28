"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Textarea } from "@/app/components/ui/textarea";
import {
  createTemplate,
  updateTemplate,
  deleteTemplate,
} from "@/actions/messages";
import { MEMBER_VARIABLES } from "@/lib/messaging/compose";
import { DeleteButton } from "@/app/admin/_components/delete-button";
import { ErrorBox, Field, OptionSelect, errorText } from "@/app/admin/_components/form-bits";
import { VariableChips, insertAtCaret } from "../../_components/message-preview";

export type TemplateFormValues = {
  id?: string;
  name: string;
  channel: "EMAIL" | "SMS";
  subject: string;
  body: string;
};

/** Set for automatic messages (src/lib/messaging/system-templates.ts): the name must stay as-is. */
type SystemInfo = { variables: string[]; required: boolean };

export function TemplateForm({
  initial,
  system,
  onDone,
}: {
  initial: TemplateFormValues;
  system?: SystemInfo;
  /** Called after save, delete or cancel. */
  onDone: () => void;
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  function set<K extends keyof TemplateFormValues>(
    key: K,
    value: TemplateFormValues[K],
  ) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload = {
      name: values.name,
      channel: values.channel,
      subject: values.subject || null,
      body: values.body,
      variables: extractVars(values.body, values.subject),
    };
    startTransition(async () => {
      try {
        if (values.id) await updateTemplate({ ...payload, id: values.id });
        else await createTemplate(payload);
        router.refresh();
        onDone();
      } catch (err) {
        setError(errorText(err, "The template didn't save. Try again."));
      }
    });
  }

  async function handleDelete() {
    if (!values.id) return;
    await deleteTemplate(values.id);
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!system && (
          <Field label="Name" required>
            <Input value={values.name} onChange={(e) => set("name", e.target.value)} required maxLength={120} />
          </Field>
        )}
        <Field label="Channel" required>
          <OptionSelect
            value={values.channel}
            onChange={(v) => set("channel", v as "EMAIL" | "SMS")}
            options={[
              { value: "EMAIL", label: "Email" },
              { value: "SMS", label: "SMS" },
            ]}
            placeholder="Channel"
            disabled={system?.required}
          />
        </Field>
      </div>

      {values.channel === "EMAIL" && (
        <Field label="Subject" required>
          <Input value={values.subject} onChange={(e) => set("subject", e.target.value)} required maxLength={200} />
        </Field>
      )}

      <div className="space-y-2">
        <Field label="Message" required>
          <Textarea
            ref={bodyRef}
            value={values.body}
            onChange={(e) => set("body", e.target.value)}
            rows={values.channel === "EMAIL" ? 12 : 6}
            required
            maxLength={10_000}
          />
        </Field>
        <VariableChips
          variables={system?.variables ?? MEMBER_VARIABLES}
          onInsert={(token) => insertAtCaret(bodyRef.current, values.body, token, (v) => set("body", v))}
        />
        {values.channel === "EMAIL" && (
          <p className="text-xs text-muted-foreground">
            Sent with the PHANET header and footer. Blank lines start a new paragraph; HTML also works.
          </p>
        )}
      </div>

      <ErrorBox error={error} />

      <div className="flex items-center justify-between gap-2 border-t pt-4">
        {/* Required automatic messages can't be deleted (the site would stop sending them). */}
        {values.id && !system?.required ? (
          <DeleteButton
            title={system ? "Stop sending this automatic message?" : `Delete "${values.name}"?`}
            description={
              system
                ? "The site stops sending it until the wording is set up again."
                : "It disappears from Compose. Messages already sent with it stay in Sent."
            }
            onDelete={handleDelete}
          />
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {values.id ? "Save changes" : "Create template"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function extractVars(...sources: string[]): string[] {
  const out = new Set<string>();
  const rx = /\{\{\s*([\w.]+)\s*\}\}/g;
  for (const src of sources) {
    let m;
    while ((m = rx.exec(src ?? "")) !== null) out.add(m[1]);
  }
  return Array.from(out);
}
