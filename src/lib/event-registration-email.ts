import { log } from "./logger";
import { prisma } from "@/lib/database";
import { getMessagingService } from "@/lib/messaging";
import { loadSystemTemplate, logAutoSend, renderSystemEmail } from "@/lib/messaging/system-templates";
import { escapeHtml } from "@/lib/rich-text";
import { registerEmailUrl } from "@/lib/event-subdomain";
import { buildEventIcs, googleCalendarUrl, icsUrl } from "@/lib/event-calendar";
import { formatMoney } from "@/lib/format";
import { balanceMinor, chargesFees, pesewas } from "@/lib/event-fees";

/**
 * Booking confirmation, with fees when the event charges them. Lives outside
 * "use server" files so payment settlement can send it too. Never throws.
 */
export async function sendRegistrationConfirmation({
  registrationId,
  updated,
  to,
}: {
  registrationId: string;
  updated: boolean;
  /** Defaults to the registrant's email. */
  to?: string | null;
}) {
  try {
    const reg = await prisma.eventRegistration.findUnique({
      where: { id: registrationId },
      select: {
        amountDue: true,
        amountPaid: true,
        registrantId: true,
        registrant: { select: { email: true, fullName: true } },
        event: {
          select: {
            id: true,
            title: true,
            slug: true,
            description: true,
            date: true,
            endDate: true,
            time: true,
            location: true,
            address: true,
            calendarReminders: true,
            paymentMode: true,
          },
        },
        attendees: {
          orderBy: { createdAt: "asc" },
          select: { tierName: true, amount: true, attendance: true, member: { select: { fullName: true } } },
        },
      },
    });
    const recipient = to ?? reg?.registrant.email;
    if (!reg || !recipient) return;
    const { event } = reg;
    // Wording lives in /admin/messages/templates (src/lib/messaging/system-templates.ts).
    const tpl = await loadSystemTemplate("event_registration_confirmation");
    if (!tpl) return;

    const charges = chargesFees(event.paymentMode) && pesewas(reg.amountDue) > 0;
    const people = reg.attendees
      .map((a) => {
        const fee = charges && a.tierName ? ` — ${escapeHtml(a.tierName)} · ${formatMoney(a.amount ?? 0)}` : "";
        const online = a.attendance === "ONLINE" ? " (online)" : "";
        return `<li>${escapeHtml(a.member.fullName)}${online}${fee}</li>`;
      })
      .join("");
    const streams = reg.attendees.some((a) => a.attendance === "ONLINE")
      ? "<p>We'll send the stream links for following online before each session.</p>"
      : "";
    const balance = balanceMinor(reg.amountDue, reg.amountPaid) / 100;
    const fees = !charges
      ? ""
      : `<p><strong>Total: ${formatMoney(reg.amountDue)}</strong><br>${
          balance === 0
            ? `Paid in full (${formatMoney(reg.amountPaid)}). Thank you!`
            : event.paymentMode === "PAY_AT_EVENT"
              ? `${formatMoney(balance)} to pay at the event.`
              : `${formatMoney(balance)} still to pay. Use the link below to complete payment.`
        }</p>`;

    const url = registerEmailUrl(event.slug);
    const date = event.date.toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    const msg = await renderSystemEmail(tpl, {
      vars: {
        firstName: reg.registrant.fullName.trim().split(/\s+/)[0] ?? "",
        status: updated ? "Registration updated" : "You're registered",
        eventTitle: event.title,
        date,
        time: event.time,
        location: event.location,
        link: url,
      },
      // Built from the booking (already escaped).
      html: {
        people: `<ul>${people}</ul>`,
        streams,
        fees,
        calendarLinks: `<a href="${escapeHtml(googleCalendarUrl(event))}">Google Calendar</a> ·
      <a href="${escapeHtml(icsUrl(event))}">Apple / Outlook (.ics)</a><br>
      The .ics file is also attached${event.calendarReminders.length ? " and includes reminders" : ""}.`,
      },
    });
    const result = await getMessagingService("EMAIL").send({
      to: recipient,
      ...msg,
      attachments: [
        {
          filename: `${event.slug}.ics`,
          content: Buffer.from(buildEventIcs(event)),
          contentType: "text/calendar; charset=utf-8; method=PUBLISH",
        },
      ],
    });
    if (!result.ok) log.error("event-registration", "email failed", { err: result.error });
    await logAutoSend({
      template: "event_registration_confirmation",
      batchName: `Registration confirmation — ${event.title}`,
      channel: "EMAIL",
      subject: tpl.subject,
      body: tpl.body,
      recipient,
      memberId: reg.registrantId,
      res: result,
    });
  } catch (err) {
    // Never fail a saved registration because the email didn't go out.
    log.error("event-registration", "email failed", { err });
  }
}
