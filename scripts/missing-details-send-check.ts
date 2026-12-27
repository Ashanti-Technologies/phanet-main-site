// Self-check for sending missing-details reminders and correcting arrival dates, end to end.
// Needs a throwaway LOCAL database with migrations applied (refuses anything else); every network call is faked.
//   createdb phanet_details_test
//   DATABASE_URL=postgresql://$USER@localhost:5432/phanet_details_test pnpm prisma migrate deploy
//   DATABASE_URL=postgresql://$USER@localhost:5432/phanet_details_test pnpm tsx scripts/missing-details-send-check.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local test database.");
  process.exit(1);
}
Object.assign(process.env, {
  RESEND_API_KEY: "re_test", ARKESEL_API_KEY: "test", ARKESEL_SENDER_ID: "PHANET", HUBTEL_CLIENT_ID: "",
  EVENT_SMS_SENDER_ID: "HoE Test", NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "", BETTER_AUTH_URL: "http://localhost:3100",
});
const calls: { url: string; body: string }[] = [];
let failing = false;
globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
  calls.push({ url: String(url instanceof Request ? url.url : url), body: String(init?.body ?? "") });
  if (failing) return Response.json({ message: "down" }, { status: 500 });
  return Response.json({ id: "x", status: "success", data: [{ id: "x" }] });
}) as typeof fetch;

async function main() {
  const { prisma } = await import("../src/lib/database");
  const { getMissingDetails, sendMissingDetailsReminder } = await import("../src/lib/missing-details");
  const { DEFAULT_REGISTRATION_FIELDS } = await import("../src/lib/schemas/event-registration.schema");
  const tag = `details-${Date.now()}`;
  const event = await prisma.event.create({
    data: {
      slug: tag, title: "Check Camp", category: "camp", type: "CAMP", date: new Date("2098-12-30T00:00:00Z"),
      endDate: new Date("2099-01-03T00:00:00Z"), time: "9am", location: "Accra", description: "", bodyHtml: "",
      status: "PUBLISHED", registrationEnabled: true, registrationFields: DEFAULT_REGISTRATION_FIELDS,
    },
  });
  const country = await prisma.country.create({ data: { id: tag, code: tag, name: "Check Country" } });
  const book = async (name: string, arrival: string, category: boolean) => {
    const user = await prisma.user.create({
      data: { id: `${tag}-${name}`, name, email: `${name}-${tag}@example.com`.toLowerCase(), emailVerified: true },
    });
    const m = await prisma.member.create({
      data: {
        userId: user.id, fullName: `${name} Test`, gender: "FEMALE", phone: "0244000000", email: "other@example.com",
        phanetProfile: { create: { lifeStage: category ? "OTHER" : null } },
      },
    });
    return prisma.eventRegistration.create({
      data: {
        eventId: event.id, registrantId: m.id, answers: { arrival_date: arrival },
        attendees: { create: { eventId: event.id, memberId: m.id, relationship: "SELF", ageGroup: "ADULT", countryId: country.id } },
      },
    });
  };
  const load = async () => getMissingDetails(await prisma.event.findUniqueOrThrow({ where: { id: event.id } }));
  try {
    const done = await book("Done", "2098-12-30", true);
    const blank = await book("Blank", "2098-12-31", false);
    const wrong = await book("Wrong", "2098-11-30", true);

    // The real script corrects the date and keeps the old one.
    const fix = (...args: string[]) =>
      execFileSync("pnpm", ["tsx", "scripts/fix-arrival-dates.ts", tag, ...args], { encoding: "utf8" });
    assert.match(fix(), /2098-11-30 → 2098-12-30[\s\S]*1 booking\(s\)[\s\S]*Dry run/);
    const answers = async () => (await prisma.eventRegistration.findUniqueOrThrow({ where: { id: wrong.id } })).answers;
    assert.deepEqual(await answers(), { arrival_date: "2098-11-30" }, "dry run writes nothing");
    fix("--apply");
    assert.deepEqual(await answers(), { arrival_date: "2098-12-30", arrival_date_was: "2098-11-30" });
    assert.match(fix("--apply"), /0 booking\(s\)/);

    const rows = await load();
    assert.deepEqual(rows.map((r) => r.id), [blank.id, wrong.id]);
    assert.match(rows[0].whatsappUrl!, /send\?phone=233244000000&text=/);

    assert.equal(await sendMissingDetailsReminder(done.id, "admin"), false, "nothing missing: no message");

    // Providers down: reported as not sent, and can be retried.
    failing = true;
    assert.equal(await sendMissingDetailsReminder(blank.id, "admin"), false);
    failing = false;
    assert.equal((await prisma.eventRegistration.findUniqueOrThrow({ where: { id: blank.id } })).detailsRemindedAt, null);

    // Two clicks at once: one email, one SMS.
    calls.length = 0;
    const both = await Promise.all([sendMissingDetailsReminder(blank.id, "admin"), sendMissingDetailsReminder(blank.id, "admin")]);
    assert.deepEqual(both.sort(), [false, true]);
    const sms = calls.filter((c) => c.url.includes("arkesel"));
    const mail = calls.filter((c) => c.url.includes("resend"));
    assert.deepEqual([sms.length, mail.length], [1, 1]);
    const text = JSON.parse(sms[0].body);
    assert.equal(text.sender, "HoE Test");
    console.log(`SMS (${text.message.length} chars): ${text.message}`);
    assert.match(text.message, /booking: Category\. Update/);
    assert.match(mail[0].body, new RegExp(`blank-${tag}@example.com`), "goes to the sign-in email");
    assert.equal(await sendMissingDetailsReminder(blank.id, "admin"), false, "not twice in a day");

    // Corrected date: told once, then off the list.
    assert.equal(await sendMissingDetailsReminder(wrong.id, "admin"), true);
    assert.deepEqual((await load()).map((r) => r.id), [blank.id]);

    // Closed: they couldn't edit, so nothing goes out.
    await prisma.event.update({ where: { id: event.id }, data: { registrationClosesAt: new Date(0) } });
    await prisma.eventRegistration.update({ where: { id: blank.id }, data: { detailsRemindedAt: null } });
    assert.equal(await sendMissingDetailsReminder(blank.id, "admin"), false);
    console.log("missing details sending: ok");
  } finally {
    await prisma.event.delete({ where: { id: event.id } });
    await prisma.member.deleteMany({ where: { userId: { startsWith: tag } } });
    await prisma.user.deleteMany({ where: { id: { startsWith: tag } } });
    await prisma.country.delete({ where: { id: country.id } });
    await prisma.messageBatch.deleteMany({ where: { name: "Missing details: Check Camp" } });
    await prisma.$disconnect();
  }
}

main().then(() => process.exit(0), (err) => {
  console.error(err);
  process.exit(1);
});
