// Confirmed bookings with blanks (questions added after people booked) or an
// arrival date we corrected, and the "please check your booking" reminder.
// Self-check: pnpm tsx scripts/missing-details-check.ts
import { log } from "./logger";
import { prisma } from "@/lib/database";
import type { Prisma } from "@/app/generated/prisma/client";
import { isRegistrationOpen } from "@/lib/event-registration";
import { registerEmailUrl } from "@/lib/event-subdomain";
import { getMessagingService, renderTemplate } from "@/lib/messaging";
import { loadSystemTemplate, logAutoSend, renderSystemEmail } from "@/lib/messaging/system-templates";
import { eventSmsSender, registrationClosesOn } from "@/lib/registration-drafts";
import { escapeHtml } from "@/lib/rich-text";
import {
  ARRIVAL_DATE_ID,
  checkAnswer,
  fieldAnswer,
  fieldsFor,
  parseRegistrationFields,
  shortDay,
  type Answers,
  type RegistrationField,
} from "@/lib/schemas/event-registration.schema";
import { whatsappShareUrl } from "@/lib/share-message";
import { toWaId } from "@/lib/whatsapp-consent";

/**
 * Booking answer holding the date someone picked before we corrected it
 * (scripts/fix-arrival-dates.ts). Not a form question, so it disappears the
 * next time they save.
 */
export const ARRIVAL_WAS_ID = `${ARRIVAL_DATE_ID}_was`;

/** Nobody is reminded twice within this (also stops double clicks). */
const REMIND_GAP_MS = 20 * 3600_000;

export type DetailItem = {
  label: string;
  /** Whose detail it is; unset = the whole booking. */
  who?: string;
  self?: boolean;
  /** We corrected it already: worth a look, nothing to fill in. */
  changed?: { from: string; to: string };
  /** Not on the form: "profile" = their own profile page, "staff" = only an admin can set it. */
  where?: "profile" | "staff";
};

type Booking = {
  answers: unknown;
  attendees: {
    relationship: string;
    attendance: string;
    ageGroup: string | null;
    countryId: string | null;
    answers: unknown;
    member: { fullName: string; gender: string | null; phanetProfile: { lifeStage: string | null } | null };
  }[];
};

/** Everything on one booking that still needs an answer (required things only), by the form's own rules. */
export function bookingDetails(b: Booking, fields: RegistrationField[]): DetailItem[] {
  const bookingAnswers = (b.answers ?? {}) as Answers;
  const items: DetailItem[] = [];
  for (const a of b.attendees) {
    const self = a.relationship === "SELF";
    const person = { who: a.member.fullName, self };
    if (!a.member.phanetProfile?.lifeStage) items.push({ label: "Category", ...person });
    if (!a.member.gender) items.push({ label: "Gender", ...person, where: self ? "profile" : "staff" });
    if (!a.ageGroup) items.push({ label: "Age group", ...person });
    if (!a.countryId) items.push({ label: "Location", ...person });
    const row = { personAnswers: (a.answers ?? {}) as Answers, bookingAnswers };
    for (const f of fieldsFor(fields, "person", a.attendance === "IN_PERSON", a.relationship === "GUEST")) {
      if (!checkAnswer(f, fieldAnswer(row, f)).ok) items.push({ label: f.label, ...person });
    }
  }
  const anyoneInPerson = b.attendees.some((a) => a.attendance === "IN_PERSON");
  for (const f of fieldsFor(fields, "booking", anyoneInPerson)) {
    const value = bookingAnswers[f.id];
    const was = bookingAnswers[ARRIVAL_WAS_ID];
    if (!checkAnswer(f, value).ok) items.push({ label: f.label });
    else if (f.id === ARRIVAL_DATE_ID && typeof was === "string" && typeof value === "string") {
      items.push({ label: f.label, changed: { from: was, to: value } });
    }
  }
  return items;
}

/** Items the booker can act on. */
const forBooker = (items: DetailItem[]) => items.filter((i) => i.where !== "staff");

/** Still worth a message: something to fill in, or a corrected date they haven't been told about. */
export const needsReminder = (items: DetailItem[], remindedAt: Date | null) =>
  forBooker(items).some((i) => !i.changed || !remindedAt);

const plainLabel = (label: string) => label.replace(/\s*[?*:.]+\s*$/, "");

/** Short list for SMS: "Category (2 people), Arrival date (now Wed 30 Dec)". */
export function itemsShort(items: DetailItem[]): string {
  const groups = new Map<string, DetailItem[]>();
  for (const i of forBooker(items)) groups.set(i.label, [...(groups.get(i.label) ?? []), i]);
  return [...groups]
    .map(([label, group]) => {
      const [first] = group;
      const note = first.changed
        ? `now ${shortDay(first.changed.to)}`
        : group.length > 1
          ? `${group.length} people`
          : first.who && !first.self
            ? first.who.trim().split(/\s+/)[0]
            : "";
      return plainLabel(label) + (note ? ` (${note})` : "");
    })
    .join(", ");
}

/** Full list for the email. */
export function itemsHtml(items: DetailItem[]): string {
  const profileUrl = `${process.env.BETTER_AUTH_URL ?? ""}/me/profile/edit`;
  const lines = forBooker(items).map((i) => {
    const label = `<strong>${escapeHtml(plainLabel(i.label))}</strong>`;
    if (i.changed) {
      return `${label}: we changed ${shortDay(i.changed.from)} to ${shortDay(i.changed.to)}. Please change it if that's wrong.`;
    }
    if (i.where === "profile") return `${label}: add it on <a href="${profileUrl}">your profile page</a>`;
    return i.who ? `${label} for ${i.self ? "you" : escapeHtml(i.who)}` : label;
  });
  return `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`;
}

const bookingSelect = {
  id: true,
  answers: true,
  detailsRemindedAt: true,
  registrant: {
    select: { id: true, fullName: true, phone: true, whatsapp: true, email: true, user: { select: { id: true, email: true } } },
  },
  attendees: {
    orderBy: { createdAt: "asc" },
    select: {
      relationship: true,
      attendance: true,
      ageGroup: true,
      countryId: true,
      answers: true,
      member: { select: { fullName: true, gender: true, phanetProfile: { select: { lifeStage: true } } } },
    },
  },
} satisfies Prisma.EventRegistrationSelect;

type EventInfo = {
  id: string;
  slug: string;
  title: string;
  status: string;
  date: Date;
  registrationEnabled: boolean;
  registrationClosesAt: Date | null;
  registrationFields: unknown;
};
type LoadedBooking = Prisma.EventRegistrationGetPayload<{ select: typeof bookingSelect }>;

function messageVars(event: EventInfo, reg: LoadedBooking, items: DetailItem[]) {
  return {
    firstName: reg.registrant.fullName.trim().split(/\s+/)[0] || "there",
    eventTitle: event.title,
    items: itemsShort(items),
    link: registerEmailUrl(event.slug),
    closesOn: registrationClosesOn(event),
    // The address they sign in with, which may differ from their contact email.
    email: reg.registrant.user?.email ?? reg.registrant.email ?? "",
  };
}

/** Admin list: every confirmed booking with something missing or a corrected date not yet mentioned. */
export async function getMissingDetails(event: EventInfo) {
  const [regs, sms] = await Promise.all([
    prisma.eventRegistration.findMany({
      where: { eventId: event.id, status: "CONFIRMED" },
      orderBy: { createdAt: "asc" },
      select: bookingSelect,
    }),
    prisma.messageTemplate.findUnique({ where: { name: "event_missing_details_sms" }, select: { body: true } }),
  ]);
  const fields = parseRegistrationFields(event.registrationFields);
  const open = isRegistrationOpen(event);
  return regs.flatMap((r) => {
    const items = bookingDetails(r, fields);
    const canAct = needsReminder(items, r.detailsRemindedAt);
    if (!canAct && !items.some((i) => i.where === "staff")) return [];
    const waId = toWaId(r.registrant.whatsapp || r.registrant.phone);
    return [
      {
        id: r.id,
        userId: r.registrant.user?.id ?? null,
        name: r.registrant.fullName,
        phone: r.registrant.phone,
        email: r.registrant.user?.email ?? r.registrant.email,
        needs: items.map((i) =>
          i.changed
            ? `${plainLabel(i.label)} corrected to ${shortDay(i.changed.to)}`
            : plainLabel(i.label) + (i.who ? ` · ${i.who}` : ""),
        ),
        remindedAt: r.detailsRemindedAt,
        canRemind:
          open && canAct && (!r.detailsRemindedAt || Date.now() - r.detailsRemindedAt.getTime() >= REMIND_GAP_MS),
        /** Opens a chat from the admin's own WhatsApp, message filled in. */
        whatsappUrl:
          open && canAct && waId && sms
            ? whatsappShareUrl(renderTemplate(sms.body, messageVars(event, r, items)), waId)
            : null,
      },
    ];
  });
}

export type MissingDetailsRow = Awaited<ReturnType<typeof getMissingDetails>>[number];

/**
 * Email and text one booker what's missing and how to fix it. Claims
 * `detailsRemindedAt` first so overlapping clicks never send twice.
 * Returns false when nothing was sent.
 */
export async function sendMissingDetailsReminder(registrationId: string, actorId: string): Promise<boolean> {
  const reg = await prisma.eventRegistration.findUnique({
    where: { id: registrationId },
    select: {
      ...bookingSelect,
      status: true,
      event: {
        select: {
          id: true,
          slug: true,
          title: true,
          status: true,
          date: true,
          registrationEnabled: true,
          registrationClosesAt: true,
          registrationFields: true,
        },
      },
    },
  });
  // They can only edit the booking while registration is open.
  if (!reg || reg.status !== "CONFIRMED" || !isRegistrationOpen(reg.event)) return false;
  const { event } = reg;
  const items = bookingDetails(reg, parseRegistrationFields(event.registrationFields));
  if (!needsReminder(items, reg.detailsRemindedAt)) return false;

  const vars = messageVars(event, reg, items);
  const phone = reg.registrant.phone;
  // Loaded before claiming so missing wording doesn't use up their reminder.
  const email = vars.email ? await loadSystemTemplate("event_missing_details_email") : null;
  const sms = phone ? await loadSystemTemplate("event_missing_details_sms") : null;
  if (!email && !sms) return false;

  const { count } = await prisma.eventRegistration.updateMany({
    where: {
      id: reg.id,
      OR: [{ detailsRemindedAt: null }, { detailsRemindedAt: { lte: new Date(Date.now() - REMIND_GAP_MS) } }],
    },
    data: { detailsRemindedAt: new Date() },
  });
  if (count === 0) return false;

  const logged = { memberId: reg.registrant.id, actorId, batchName: `Missing details: ${event.title}` };
  let sent = false;
  try {
    if (email) {
      const msg = await renderSystemEmail(email, { vars, html: { items: itemsHtml(items) } });
      const res = await getMessagingService("EMAIL").send({ to: vars.email, ...msg });
      if (!res.ok) log.error("missing-details", "reminder email failed", { registrationId, err: res.error });
      sent ||= res.ok;
      await logAutoSend({ ...logged, template: "event_missing_details_email", channel: "EMAIL", ...email, recipient: vars.email, res });
    }
  } catch (err) {
    log.error("missing-details", "reminder email failed", { registrationId, err });
  }
  try {
    if (sms && phone) {
      const res = await getMessagingService("SMS").send({
        to: phone,
        body: renderTemplate(sms.body, vars),
        from: eventSmsSender(),
      });
      if (!res.ok) log.error("missing-details", "reminder sms failed", { registrationId, err: res.error });
      sent ||= res.ok;
      await logAutoSend({ ...logged, template: "event_missing_details_sms", channel: "SMS", body: sms.body, recipient: phone, res });
    }
  } catch (err) {
    log.error("missing-details", "reminder sms failed", { registrationId, err });
  }
  // Nothing got through: free the claim so an admin can try again.
  if (!sent) {
    await prisma.eventRegistration.update({
      where: { id: reg.id },
      data: { detailsRemindedAt: reg.detailsRemindedAt },
    });
  }
  return sent;
}
