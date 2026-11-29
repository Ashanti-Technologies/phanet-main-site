import { NextResponse } from "next/server";
import { prisma } from "@/lib/database";
import { log } from "@/lib/logger";
import { getMessagingService, renderTemplate } from "@/lib/messaging";
import { loadSystemTemplate, logAutoSend, renderSystemEmail } from "@/lib/messaging/system-templates";
import { YOUTUBE_LIVE_URL } from "@/lib/youtube";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Sunday afternoons (Vercel cron): remind guests who planned their first
 * Elim Hour on /new-here that it starts tonight. Each guest is claimed
 * (remindedAt set) before sending, so a re-run never double-texts.
 *
 * Auth: requires `Authorization: Bearer <CRON_SECRET>` header.
 */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const due = await prisma.guest.findMany({
    where: { remindedAt: null, plannedFor: { gt: now, lte: new Date(now.getTime() + 24 * 3600_000) } },
    select: {
      id: true,
      plannedFor: true,
      member: { select: { id: true, fullName: true, email: true, phone: true, notifyByEmail: true, notifyBySms: true } },
    },
    // ponytail: 300 per run, sent one by one; batch if Sunday sign-ups outgrow it.
    take: 300,
  });

  // Wording lives in /admin/messages/templates (src/lib/messaging/system-templates.ts).
  const [email, sms] = await Promise.all([
    loadSystemTemplate("guest_reminder_email"),
    loadSystemTemplate("guest_reminder_sms"),
  ]);
  // Don't mark anyone reminded when there's nothing to send them.
  if (!email && !sms) return NextResponse.json({ ok: true, due: due.length, sent: 0, reason: "templates missing" });

  let sent = 0;
  for (const g of due) {
    const { count } = await prisma.guest.updateMany({
      where: { id: g.id, remindedAt: null },
      data: { remindedAt: new Date() },
    });
    if (count === 0) continue;

    const first = g.member.fullName.trim().split(/\s+/)[0] || "there";
    const time = g.plannedFor.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
    const vars = { firstName: first, time, link: YOUTUBE_LIVE_URL };
    try {
      if (email && g.member.email && g.member.notifyByEmail) {
        const msg = await renderSystemEmail(email, { vars });
        const res = await getMessagingService("EMAIL").send({ to: g.member.email, ...msg });
        if (!res.ok) log.error("guests", "reminder email failed", { guestId: g.id, err: res.error });
        await logAutoSend({
          template: "guest_reminder_email",
          batchName: "First-visit guest reminder",
          channel: "EMAIL",
          subject: email.subject,
          body: email.body,
          recipient: g.member.email,
          memberId: g.member.id,
          res,
        });
      }
      if (sms && g.member.phone && g.member.notifyBySms) {
        const res = await getMessagingService("SMS").send({
          to: g.member.phone,
          body: renderTemplate(sms.body, vars),
        });
        if (!res.ok) log.error("guests", "reminder sms failed", { guestId: g.id, err: res.error });
        await logAutoSend({
          template: "guest_reminder_sms",
          batchName: "First-visit guest reminder",
          channel: "SMS",
          body: sms.body,
          recipient: g.member.phone,
          memberId: g.member.id,
          res,
        });
      }
      sent++;
    } catch (err) {
      log.error("guests", "reminder failed", { guestId: g.id, err });
    }
  }

  log.info("guests", "reminder run", { due: due.length, sent });
  return NextResponse.json({ ok: true, due: due.length, sent });
}
