// Self-check for event check-in against a real database: simultaneous and late saves, walk-ins, self check-in.
// Needs a throwaway LOCAL database with migrations applied (refuses anything else):
//   createdb phanet_checkin_test
//   DATABASE_URL=postgresql://$USER@localhost:5432/phanet_checkin_test pnpm prisma migrate deploy
//   DATABASE_URL=postgresql://$USER@localhost:5432/phanet_checkin_test pnpm tsx scripts/check-in-flow-check.ts
import assert from "node:assert/strict";

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local test database.");
  process.exit(1);
}
Object.assign(process.env, { NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "", BETTER_AUTH_URL: "http://localhost:3100" });

const MIN = 60_000;

async function main() {
  const { prisma } = await import("../src/lib/database");
  const { arrivalId, ensureArrival, findPeople, loadDesk, newCheckInCode, personCheckIns, saveCheckIns, tagUnbooked } = await import("../src/lib/check-in");
  const { getEventAttendeeRows } = await import("../src/lib/event-registration");
  const { mergeMembers } = await import("../src/lib/member-merge");
  const { lookupForSelfCheckIn, selfCheckIn } = await import("../src/actions/self-check-in");

  const tag = `checkin-${Date.now()}`;
  const now = Date.now();
  const code = newCheckInCode();
  const n = String(now).slice(-7); // unique phone numbers per run
  const ama = await prisma.user.create({ data: { id: `${tag}-ama`, name: "Ama Usher", email: `ama-${tag}@example.test`, emailVerified: true } });
  const kofi = await prisma.user.create({ data: { id: `${tag}-kofi`, name: "Kofi Usher", email: `kofi-${tag}@example.test`, emailVerified: true } });
  const by = (userId: string) => ({ method: "MANUAL" as const, userId });
  const event = await prisma.event.create({
    data: {
      slug: tag, title: `Camp ${tag}`, category: "camp", type: "CAMP", date: new Date(now - 60 * MIN), endDate: new Date(now + 3 * 86_400_000),
      time: "9am", location: "Accra", description: "", bodyHtml: "", status: "PUBLISHED", checkInCode: code,
      sessions: {
        create: [
          { title: "Now", date: new Date(now - 30 * MIN), endsAt: new Date(now + 60 * MIN) },
          { title: "Tomorrow", date: new Date(now + 1440 * MIN), endsAt: new Date(now + 1500 * MIN) },
        ],
      },
    },
    include: { sessions: { orderBy: { date: "asc" } } },
  });
  const [session, tomorrow] = event.sessions;
  const member = (fullName: string, phone?: string) => prisma.member.create({ data: { fullName, phone, city: tag } });
  const book = async (status: "CONFIRMED" | "PENDING_PAYMENT", people: { id: string }[], checkedInAt?: Date) =>
    prisma.eventRegistration.create({
      data: {
        eventId: event.id, registrantId: people[0].id, status,
        attendees: { create: people.map((p, i) => ({ eventId: event.id, memberId: p.id, relationship: i ? "CHILD" : "SELF", ageGroup: i ? "CHILD" : "ADULT", checkedInAt })) },
      },
    });

  try {
    const mum = await member("Akosua Mensah Boateng", `024${n}`);
    const child = await member("Yaw Boateng");
    const unpaid = await member("Esi Owusu", `+233 20 ${n}`);
    const early = await member("Kwame Early", `027${n}`);
    await book("CONFIRMED", [mum, child]);
    await book("PENDING_PAYMENT", [unpaid]);
    const before = new Date(now - 20 * MIN);
    await book("CONFIRMED", [early], before);

    // Arrival row: made once even when two people open the screen together; old ticks come along.
    const ids = await Promise.all([ensureArrival(event), ensureArrival(event)]);
    assert.deepEqual(ids, [arrivalId(event.id), arrivalId(event.id)]);
    const at = async (serviceId: string, memberId: string) =>
      (await prisma.attendance.findUnique({ where: { memberId_serviceId: { memberId, serviceId } } }));
    assert.equal((await at(ids[0], early.id))?.checkedInAt.getTime(), before.getTime());

    // Two people save the same person at the same moment: one row, the earlier tap.
    await Promise.all([
      saveCheckIns(session.id, [{ memberId: mum.id, ago: 1 * MIN }], by(ama.id)),
      saveCheckIns(session.id, [{ memberId: mum.id, ago: 5 * MIN }], by(kofi.id)),
      saveCheckIns(session.id, [{ memberId: mum.id }], by(ama.id)),
    ]);
    assert.equal(await prisma.attendance.count({ where: { serviceId: session.id, memberId: mum.id } }), 1);
    let row = await at(session.id, mum.id);
    assert.ok(Math.abs(row!.checkedInAt.getTime() - (Date.now() - 5 * MIN)) < 10_000);
    assert.equal(row!.checkedInById, kofi.id);

    // Again later: time unchanged. A late retry of an earlier tap: time moves back.
    await saveCheckIns(session.id, [{ memberId: mum.id }], by(ama.id));
    assert.equal((await at(session.id, mum.id))!.checkedInAt.getTime(), row!.checkedInAt.getTime());
    await saveCheckIns(session.id, [{ memberId: mum.id, ago: 12 * MIN }], by(ama.id));
    row = await at(session.id, mum.id);
    assert.ok(Math.abs(row!.checkedInAt.getTime() - (Date.now() - 12 * MIN)) < 10_000);
    assert.ok(row!.createdAt.getTime() - row!.checkedInAt.getTime() > 10 * MIN, "saved time still shows it was late");

    // A bad entry never blocks the rest of a phone's unsaved list.
    const mixed = await saveCheckIns(session.id, [{ memberId: "gone" }, { memberId: child.id }, { memberId: early.id, ago: 8 * 24 * 60 * MIN }], by(ama.id));
    assert.deepEqual(mixed, { saved: [child.id], skipped: ["gone", early.id] });

    // Walk-in: arrives, then is on the list (and findable by phone) at the next session.
    const walkIn = await member("Abena Walker", `055${n}`);
    await saveCheckIns(ids[0], [{ memberId: walkIn.id, ageGroup: "ADULT" }], by(ama.id));
    await tagUnbooked(event, [walkIn.id, mum.id]);
    assert.equal(await prisma.memberTag.count({ where: { tag: { label: event.title } } }), 1, "only the walk-in is tagged here");
    const desk = (await loadDesk(session.id))!;
    assert.deepEqual(desk.people.map((p) => p.name), ["Abena Walker", "Akosua Mensah Boateng", "Esi Owusu", "Kwame Early", "Yaw Boateng"]);
    assert.equal(desk.people[0].booking, null);
    assert.equal(desk.people[1].phoneEnd, n.slice(-3));
    assert.ok(!JSON.stringify(desk).includes(n), "full phone numbers never reach the screen");
    assert.equal(desk.checks.find((c) => c.memberId === mum.id)?.by, "Ama Usher");
    // Earlier check-ins stay in view from any session, and can be narrowed to one.
    assert.deepEqual(new Set(desk.list.map((c) => c.serviceId)), new Set([ids[0], session.id]));
    assert.equal(desk.listTotal, await prisma.attendance.count({ where: { service: { eventId: event.id } } }));
    const arrivalsOnly = (await loadDesk(session.id, ids[0]))!;
    assert.deepEqual(arrivalsOnly.list.map((c) => c.name), ["Abena Walker", "Kwame Early"], "newest first");
    assert.deepEqual(arrivalsOnly.checks, desk.checks, "the filter doesn't change who's in now");
    const mine = await personCheckIns(event.id, walkIn.id);
    assert.deepEqual(mine.map((c) => [c.title.split(" · ").at(-1), !!c.at]), [["Arrival", true], ["Now", false]], "sessions that haven't opened are left out");
    assert.equal((await findPeople(event.id, { phone: `055${n}` }))[0].id, walkIn.id);
    assert.equal(await prisma.eventAttendee.count({ where: { memberId: walkIn.id } }), 0, "no booking was made");

    // Registrations page, dashboard and CSV read the same arrivals.
    const arrived = async () => (await getEventAttendeeRows(event.id)).filter((r) => r.checkedIn).map((r) => r.name);
    assert.deepEqual(await arrived(), ["Kwame Early"]);
    await saveCheckIns(ids[0], [{ memberId: mum.id }], by(ama.id));
    assert.deepEqual((await arrived()).sort(), ["Akosua Mensah Boateng", "Kwame Early"]);
    await prisma.attendance.deleteMany({ where: { serviceId: ids[0], memberId: early.id } });
    assert.deepEqual(await arrived(), ["Akosua Mensah Boateng"], "undo wins over the old tick");

    // Self check-in: by phone in any format, names cut short for everyone.
    const look = (over: object = {}) => lookupForSelfCheckIn({ code, place: "hall", search: `+233 24 ${n}`, ...over });
    const found = await look();
    assert.deepEqual(found.success && found.data.map((p) => p.name), ["Akosua Mensah B.", "Yaw B."]);
    const unpaidFound = await look({ search: `020${n}`, code: code.toLowerCase() });
    assert.equal(unpaidFound.success, true, "unpaid bookings can check in");
    const refusals = await Promise.all([look({ code: "ZZZZZZ" }), look({ search: "0200000001" }), look({ search: "123" })]);
    assert.deepEqual(new Set(refusals.map((r) => JSON.stringify(r))).size, 1, "every failure looks the same");
    assert.equal(refusals[0].success, false);

    // By name: any part of it, in any order, and a list when several people fit.
    const names = async (search: string) => {
      const res = await look({ search });
      return res.success ? res.data.map((p) => p.name) : null;
    };
    assert.deepEqual(await names("boat"), ["Akosua Mensah B.", "Yaw B."]);
    assert.deepEqual(await names("boateng  AKÓSUA"), ["Akosua Mensah B."]);
    assert.deepEqual(await names("Abena"), ["Abena W."], "came without a booking");
    for (const search of ["Ak", "Nobody", "osua", "%%%", " "]) assert.deepEqual(await look({ search }), refusals[0], `"${search}" finds nobody`);

    const self = (over: object = {}) =>
      selfCheckIn({ code, place: "hall", search: `020${n}`, serviceId: session.id, memberIds: [unpaid.id], ...over });
    assert.equal((await self({ memberIds: [mum.id] })).success, false, "someone else's id");
    assert.equal((await self({ serviceId: tomorrow.id })).success, false, "session not open");
    // Starting in half an hour: staff can check people in, but nobody can do it themselves.
    await prisma.service.update({ where: { id: tomorrow.id }, data: { date: new Date(Date.now() + 30 * MIN) } });
    assert.equal((await self({ serviceId: tomorrow.id })).success, false, "self check-in waits for the start");
    assert.deepEqual((await saveCheckIns(tomorrow.id, [{ memberId: unpaid.id }], by(ama.id))).saved, [unpaid.id]);
    await prisma.attendance.deleteMany({ where: { serviceId: tomorrow.id } });
    await prisma.service.update({ where: { id: tomorrow.id }, data: { date: tomorrow.date } });
    assert.equal((await self({ serviceId: ids[0] })).success, false, "hall link can't record arrival");
    assert.equal((await self({ place: "arrive" })).success, false, "gate link can't record a session");
    assert.equal(await at(session.id, unpaid.id), null);
    assert.equal((await self({ search: "Abena" })).success, false, "not in the names they searched");
    assert.equal((await self({ search: "Esi" })).success, true);
    assert.equal((await at(session.id, unpaid.id))?.method, "SELF");
    const gate = (over: object = {}) => self({ place: "arrive", serviceId: ids[0], ...over });
    const typed = (t: number) => new Date(t).toISOString().slice(0, 16);
    assert.equal((await gate({ arrivedAt: typed(Date.now() + 10 * MIN) })).success, false, "not in the future");
    assert.equal((await gate({ arrivedAt: typed(now - 3 * 1440 * MIN) })).success, false, "too long before the event");
    assert.equal(await at(ids[0], unpaid.id), null);
    assert.equal((await gate()).success, true);
    assert.ok(Date.now() - (await at(ids[0], unpaid.id))!.checkedInAt.getTime() < 10_000, "now unless they say");
    const dayBefore = typed(now - 60 * MIN).slice(0, 10) + "T00:00";
    const yesterday = typed(new Date(`${dayBefore}Z`).getTime() - 450 * MIN);
    assert.equal((await gate({ arrivedAt: yesterday })).success, true);
    assert.equal(typed((await at(ids[0], unpaid.id))!.checkedInAt.getTime()), yesterday, "the day before counts");
    const hallAt = (await at(session.id, unpaid.id))!.checkedInAt.getTime();
    await self({ arrivedAt: yesterday });
    assert.equal((await at(session.id, unpaid.id))!.checkedInAt.getTime(), hallAt, "a session's time can't be typed");
    await prisma.event.update({ where: { id: event.id }, data: { status: "DRAFT" } });
    assert.equal((await look()).success, false, "unpublished event");

    // Merging a duplicate made at the door keeps the earlier time.
    const twin = await member("Akosua Boateng");
    await saveCheckIns(session.id, [{ memberId: twin.id, ago: 25 * MIN }], by(ama.id));
    assert.equal((await mergeMembers(mum.id, twin.id)).ok, true);
    assert.ok(Math.abs((await at(session.id, mum.id))!.checkedInAt.getTime() - (Date.now() - 25 * MIN)) < 10_000);

    console.log("✓ check-in flow checks passed");
  } finally {
    await prisma.event.deleteMany({ where: { slug: tag } });
    await prisma.member.deleteMany({ where: { city: tag } });
    await prisma.tag.deleteMany({ where: { label: `Camp ${tag}` } });
    await prisma.user.deleteMany({ where: { id: { startsWith: tag } } });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
