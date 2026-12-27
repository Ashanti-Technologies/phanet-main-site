import type { ReactNode } from "react";
import { prisma } from "@/lib/database";
import { log } from "@/lib/logger";
import { escapeHtml } from "@/lib/rich-text";
import { renderEmail } from "@/lib/email-templates/render";
import { BrandedTextEmail, blockMarker } from "@/lib/email-templates/BrandedTextEmail";
import type { MessageChannel, SendResult } from "./types";
import { renderTemplate } from "./utils";

/**
 * Messages the site sends on its own (crons, reminders). Their wording lives
 * only in MessageTemplate rows with these names (seeded by migrations, e.g.
 * 20261129170000_automatic_message_templates), edited at
 * /admin/messages/templates. This list is just what the admin UI needs to know.
 */
export type SystemTemplate = {
  name: string;
  label: string;
  description: string;
  channel: MessageChannel;
  variables: string[];
  /** The sender expects this exact channel, and the row can't be deleted. */
  required: boolean;
};

const EVENT_VARS = ["firstName", "eventTitle", "link", "closesOn"];
const DETAILS_VARS = ["firstName", "eventTitle", "items", "link", "closesOn", "email"];
const GUEST_VARS = ["firstName", "time", "link"];

export const SYSTEM_TEMPLATES: SystemTemplate[] = [
  {
    name: "event_reminder_sms",
    label: "Event registration reminder (SMS)",
    description: "Sent to people who started registering for an event but haven't finished (after a day idle, at most twice). An event can override it in its own settings.",
    channel: "SMS",
    variables: EVENT_VARS,
    required: true,
  },
  {
    name: "event_reminder_email",
    label: "Event registration reminder (email)",
    description: "Email version of the reminder above.",
    channel: "EMAIL",
    variables: EVENT_VARS,
    required: true,
  },
  {
    name: "event_missing_details_sms",
    label: "Event missing details (SMS)",
    description: "Sent from an event's Registrations → Missing details list to people whose booking has blanks. {{items}} is the short list of what's missing. Also used for the WhatsApp button there.",
    channel: "SMS",
    variables: DETAILS_VARS,
    required: true,
  },
  {
    name: "event_missing_details_email",
    label: "Event missing details (email)",
    description: "Email version of the message above. {{items}} is the full list, {{email}} the address they sign in with.",
    channel: "EMAIL",
    variables: DETAILS_VARS,
    required: true,
  },
  {
    name: "guest_reminder_sms",
    label: "First-visit guest reminder (SMS)",
    description: "Sent on Sunday afternoon to guests who planned their first Elim Hour on /new-here.",
    channel: "SMS",
    variables: GUEST_VARS,
    required: true,
  },
  {
    name: "guest_reminder_email",
    label: "First-visit guest reminder (email)",
    description: "Email version of the guest reminder above.",
    channel: "EMAIL",
    variables: GUEST_VARS,
    required: true,
  },
  {
    name: "event_registration_confirmation",
    label: "Event registration confirmation",
    description: "Sent when someone registers for an event, updates their booking, or pays for it online. {{people}}, {{streams}}, {{fees}} and {{calendarLinks}} are filled in from the booking.",
    channel: "EMAIL",
    variables: ["firstName", "status", "eventTitle", "date", "time", "location", "people", "streams", "fees", "calendarLinks", "link"],
    required: true,
  },
  {
    name: "pledge_thank_you",
    label: "Project pledge thank-you",
    description: "Sent to someone right after they pledge to support a project. {{details}} is the project/amount table.",
    channel: "EMAIL",
    variables: ["firstName", "fullName", "projectTitle", "amount", "details"],
    required: true,
  },
  {
    name: "pledge_admin_alert",
    label: "New pledge alert (to admins)",
    description: "Sent to the admin inbox (ADMIN_NOTIFICATION_EMAIL) when someone pledges. {{details}} is the pledge table, {{button}} the dashboard link.",
    channel: "EMAIL",
    variables: ["donorName", "projectTitle", "amount", "adminUrl", "details", "button"],
    required: true,
  },
  {
    name: "gift_receipt",
    label: "Online gift receipt",
    description: "Sent once an online gift (/give, or paying a pledge) is confirmed by the payment provider. {{details}} is the amount/fund/date/reference table.",
    channel: "EMAIL",
    variables: ["firstName", "amount", "givenTo", "date", "reference", "details"],
    required: true,
  },
  {
    name: "monthly_gift_paused",
    label: "Monthly gift paused",
    description: "Sent when a monthly card gift is paused after repeated declined charges. {{details}} is the amount/fund table.",
    channel: "EMAIL",
    variables: ["firstName", "amount", "fund", "giveUrl", "details"],
    required: true,
  },
  {
    name: "birthday_default",
    label: "Birthday greeting",
    description: "Sent each morning to members whose birthday is today, by email or SMS. Delete it to stop birthday greetings.",
    channel: "EMAIL",
    variables: ["firstName", "fullName", "preferredName", "unitName"],
    required: false,
  },
];

export const systemTemplate = (name: string) => SYSTEM_TEMPLATES.find((t) => t.name === name);

/** The saved wording, or null (logged) when an admin hasn't set it up: callers skip sending. */
export async function loadSystemTemplate(name: string): Promise<{ subject?: string; body: string } | null> {
  const row = await prisma.messageTemplate.findUnique({ where: { name }, select: { subject: true, body: true } });
  if (!row) log.warn("messages", "automatic template missing; not sending", { template: name });
  return row && { subject: row.subject ?? undefined, body: row.body };
}

/**
 * Render an automatic email in the branded shell. `vars` are plain text (escaped
 * in the body), `html` are pre-built HTML snippets, `blocks` are styled React
 * pieces placed where the body has `{{name}}`. The subject is also the preview.
 */
export async function renderSystemEmail(
  tpl: { subject?: string; body: string },
  { vars, html = {}, blocks = {} }: { vars: Record<string, string>; html?: Record<string, string>; blocks?: Record<string, ReactNode> },
) {
  const subject = renderTemplate(tpl.subject ?? "", vars);
  const bodyVars = {
    ...Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, escapeHtml(v)])),
    ...html,
    ...Object.fromEntries(Object.keys(blocks).map((k) => [k, blockMarker(k)])),
  };
  const { html: body, text } = await renderEmail(
    BrandedTextEmail({ preview: subject, htmlBody: renderTemplate(tpl.body, bodyVars), blocks }),
  );
  return { subject, body, text };
}

/**
 * Why saving/deleting a template would break an automatic message, or null.
 * `before` = the saved row's name (update/delete); `after` = the new values (create/update).
 */
export function systemTemplateProblem(
  before: string | null,
  after: { name: string; channel: MessageChannel } | null,
): string | null {
  const was = before ? systemTemplate(before) : undefined;
  if (was && after?.name !== was.name) {
    return was.required
      ? `"${was.label}" is used by the site automatically and can't be renamed or deleted.`
      : after
        ? `"${was.label}" is used by the site automatically and can't be renamed.`
        : null;
  }
  const s = after && systemTemplate(after.name);
  if (s?.required && after!.channel !== s.channel) return `"${s.label}" must stay ${s.channel}.`;
  return null;
}

/**
 * Record one automatic send under Messages → Batches. Sends with the same
 * `batchName` on the same (UTC) day share a batch. Never throws: a logging
 * failure must not stop or repeat the send.
 */
export async function logAutoSend(input: {
  template: string;
  batchName: string;
  channel: MessageChannel;
  subject?: string;
  body: string;
  recipient: string;
  memberId?: string | null;
  res: SendResult;
  /** Admin who triggered it; crons use "system". */
  actorId?: string;
}) {
  try {
    const { res } = input;
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    // ponytail: find-then-create can race into two batches for one day; harmless (both still count).
    const existing = await prisma.messageBatch.findFirst({
      where: { name: input.batchName, channel: input.channel, createdAt: { gte: today } },
      select: { id: true },
    });
    const batchId =
      existing?.id ??
      (
        await prisma.messageBatch.create({
          data: {
            name: input.batchName,
            channel: input.channel,
            templateId:
              (await prisma.messageTemplate.findUnique({ where: { name: input.template }, select: { id: true } }))?.id ??
              null,
            subject: input.subject ?? null,
            body: input.body,
            segmentJson: { type: "automatic", template: input.template },
            status: "SENDING",
            startedAt: new Date(),
            createdById: input.actorId ?? "system",
          },
          select: { id: true },
        })
      ).id;
    await prisma.messageLog.create({
      data: {
        batchId,
        memberId: input.memberId ?? null,
        channel: input.channel,
        recipient: input.recipient,
        status: res.ok ? "SENT" : "FAILED",
        provider: res.provider,
        providerRef: res.providerRef,
        error: res.error,
        sentAt: res.ok ? new Date() : undefined,
      },
    });
    const b = await prisma.messageBatch.update({
      where: { id: batchId },
      data: {
        recipients: { increment: 1 },
        ...(res.ok ? { successes: { increment: 1 } } : { failures: { increment: 1 } }),
        finishedAt: new Date(),
      },
      select: { successes: true, failures: true },
    });
    await prisma.messageBatch.update({
      where: { id: batchId },
      data: { status: b.failures === 0 ? "SENT" : b.successes === 0 ? "FAILED" : "PARTIAL" },
    });
  } catch (err) {
    log.error("messages", "auto-send log failed", { template: input.template, err });
  }
}
