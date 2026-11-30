"use client";

import { useState, useTransition } from "react";
import { MessageCircle } from "lucide-react";
import { revokeWhatsAppLink, startWhatsAppLink, unlinkWhatsApp } from "@/actions/ask";
import { Button, buttonVariants } from "@/app/components/ui/button";

type Linked = { number: string; expires: string };

/** Link this admin's WhatsApp number so "/ask …" works there. */
export function WhatsAppLink({
  linked,
  botUrl,
  previewing,
  days,
}: {
  linked: Linked | null;
  botUrl: string;
  previewing: boolean;
  days: number;
}) {
  const [code, setCode] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        <div className="space-y-1 text-sm">
          <p className="font-medium">Ask on WhatsApp</p>
          {linked ? (
            <p className="text-muted-foreground">
              Linked to {linked.number} until {linked.expires}. Start with <code>/ask</code>; follow-ups for the next 15 minutes
              don&apos;t need it, and <code>/done</code> goes back to Elim. Answers aren&apos;t kept in the chat log.
            </p>
          ) : code ? (
            <p className="text-muted-foreground">
              From your phone, send <code className="font-semibold text-foreground">LINK {code}</code> to PHANET on
              WhatsApp within 15 minutes, then refresh this page.
            </p>
          ) : (
            <p className="text-muted-foreground">
              Link your number to ask the same questions on WhatsApp. Same access, read-only, for {days} days at a time.
            </p>
          )}
        </div>
      </div>
      {!previewing &&
        (linked ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => start(() => unlinkWhatsApp())}>
            Unlink
          </Button>
        ) : code ? (
          <a
            href={`${botUrl}?text=${encodeURIComponent(`LINK ${code}`)}`}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ size: "sm" })}
          >
            Open WhatsApp
          </a>
        ) : (
          <Button size="sm" disabled={pending} onClick={() => start(async () => setCode((await startWhatsAppLink()).code))}>
            Use on WhatsApp
          </Button>
        ))}
    </div>
  );
}

/** Super Admins: every linked number, with revoke. */
export function LinkedNumbers({
  links,
  previewing,
}: {
  links: { waId: string; number: string; name: string; expires: string }[];
  previewing: boolean;
}) {
  const [pending, start] = useTransition();
  if (links.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="mb-3 text-sm font-medium">Admins using Ask on WhatsApp</p>
      <ul className="divide-y divide-border text-sm">
        {links.map((l) => (
          <li key={l.waId} className="flex items-center justify-between gap-3 py-2">
            <span>
              {l.name} <span className="text-muted-foreground">· {l.number} · until {l.expires}</span>
            </span>
            {!previewing && (
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => start(() => revokeWhatsAppLink(l.waId))}
              >
                Revoke
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
