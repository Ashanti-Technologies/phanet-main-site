"use client";

import { CHANNEL_LABEL, smsSegments } from "@/lib/messaging/compose";

export { CHANNEL_LABEL };

/** A bare email body in a minimal page, for bodies that aren't sent in the branded shell. */
export const bareEmail = (body: string) =>
  `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:16px;font:14px/1.5 system-ui,sans-serif;color:#111;background:#fff">${body}</body>`;

/** How a message arrives: an email in a sandboxed frame, or an SMS as text with its billing. */
export function MessagePreview({
  channel,
  subject,
  html,
  text,
  className,
}: {
  channel: "EMAIL" | "SMS";
  subject?: string;
  /** Email: the full HTML document. */
  html?: string;
  /** SMS: the message text. */
  text?: string;
  className?: string;
}) {
  if (channel === "EMAIL") {
    return (
      <div className={className}>
        <p className="mb-2 truncate text-sm font-medium">{subject || <span className="text-muted-foreground">No subject</span>}</p>
        {/* Empty sandbox: no scripts, forms or navigation from message HTML. */}
        <iframe title="Email preview" sandbox="" srcDoc={html ?? ""} className="h-96 w-full rounded-md border bg-white" />
      </div>
    );
  }
  const sms = smsSegments(text ?? "");
  return (
    <div className={className}>
      <p className="whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 text-sm leading-6">
        {text || <span className="text-muted-foreground">Nothing written yet.</span>}
      </p>
      <p className="mt-1.5 font-mono text-xs tabular-nums text-muted-foreground">
        {sms.length} characters, {sms.segments} {sms.segments === 1 ? "text" : "texts"}
        {sms.unicode && " (special characters shorten each text to 70)"}
      </p>
    </div>
  );
}

/** Click-to-insert `{{variables}}` under a message box. */
export function VariableChips({ variables, onInsert }: { variables: string[]; onInsert: (token: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <span>Insert</span>
      {variables.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onInsert(`{{${v}}}`)}
          className="rounded-md border bg-muted/40 px-2 py-0.5 font-mono hover:bg-muted"
        >
          {`{{${v}}}`}
        </button>
      ))}
    </div>
  );
}

/** Put `token` at the caret of a textarea-backed value. */
export function insertAtCaret(el: HTMLTextAreaElement | null, value: string, token: string, set: (v: string) => void) {
  if (!el) return set(value + token);
  const { selectionStart: a, selectionEnd: b } = el;
  set(value.slice(0, a) + token + value.slice(b));
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(a + token.length, a + token.length);
  });
}
