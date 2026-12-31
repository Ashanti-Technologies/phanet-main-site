"use server";

import { getServerAuthSession } from "@/lib/auth";
import { prisma } from "@/lib/database";
import { ensureArrival, eventByCode, findPeople, saveCheckIns } from "@/lib/check-in";
import { arrivalOpen, arrivedTime, selfOpenSessions } from "@/lib/check-in-window";
import { selfCheckInSchema, selfLookupSchema } from "@/lib/schemas/check-in.schema";
import type { z } from "zod";

// Public: anyone with the event's link. Every failure gives the same answer, and nothing says who
// is already checked in, so the page can't be used to look people up.
// ponytail: no per-IP limit, since a whole camp can share one connection; the random code is the barrier.
const SEE_DESK = {
  success: false as const,
  error: "We couldn't find that name or number. Check the spelling, or see the check-in desk.",
};

/** What can be checked in to right now through this link, or null. */
async function openNow(code: string, place: "arrive" | "hall") {
  const event = await eventByCode(code);
  if (!event) return null;
  const now = new Date();
  if (place === "arrive") return { event, serviceIds: arrivalOpen(event, now) ? [await ensureArrival(event)] : [] };
  return { event, serviceIds: selfOpenSessions(event.sessions, now).map((s) => s.id) };
}

async function whoIs(eventId: string, search: string | undefined) {
  if (search !== undefined) return findPeople(eventId, /\p{L}/u.test(search) ? { name: search } : { phone: search });
  const session = await getServerAuthSession();
  return session ? findPeople(eventId, { userId: session.user.id }) : [];
}

/** The people a name or phone number (or, without one, the signed-in person) may check in. */
export async function lookupForSelfCheckIn(input: z.input<typeof selfLookupSchema>) {
  const parsed = selfLookupSchema.safeParse(input);
  if (!parsed.success) return SEE_DESK;
  const open = await openNow(parsed.data.code, parsed.data.place);
  if (!open?.serviceIds.length) return SEE_DESK;
  const people = await whoIs(open.event.id, parsed.data.search);
  return people.length ? { success: true as const, data: people } : SEE_DESK;
}

export async function selfCheckIn(input: z.input<typeof selfCheckInSchema>) {
  const parsed = selfCheckInSchema.safeParse(input);
  if (!parsed.success) return SEE_DESK;
  const { code, place, search, serviceId, memberIds, arrivedAt } = parsed.data;
  const open = await openNow(code, place);
  if (!open) return SEE_DESK;
  if (!open.serviceIds.includes(serviceId)) {
    return { success: false as const, error: "Check-in for this session has closed. Please see the check-in desk." };
  }
  // Look them up again: the ids came from the browser.
  const allowed = new Set((await whoIs(open.event.id, search)).map((p) => p.id));
  if (!memberIds.every((id) => allowed.has(id))) return SEE_DESK;
  const now = new Date();
  const at = place === "arrive" && arrivedAt ? arrivedTime(arrivedAt, open.event, now) : now;
  if (!at) return { success: false as const, error: "Choose the day and time you arrived. It can't be in the future." };
  const ago = now.getTime() - at.getTime();
  const { saved } = await saveCheckIns(serviceId, memberIds.map((memberId) => ({ memberId, ago })), { method: "SELF", userId: null });
  if (!saved.length) return SEE_DESK;
  const service = await prisma.service.findUnique({ where: { id: serviceId }, select: { title: true, isArrival: true } });
  return { success: true as const, data: { count: saved.length, session: service?.isArrival ? null : (service?.title ?? null) } };
}
