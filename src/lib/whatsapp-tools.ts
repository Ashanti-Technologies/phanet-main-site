import type { ChatCompletionTool } from "groq-sdk/resources/chat/completions";
import { APP_CONFIG } from "@/constants";
import { prisma } from "@/lib/database";
import { track } from "@/lib/posthog-server";

/** Elim's WhatsApp tools: live site data, so it never guesses dates or links. */
const SITE = "https://www.phanerosisnetwork.com";

export const ELIM_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "save_prayer_request",
      description: "Pass the person's prayer request to the PHANET prayer team. Only call after they agree.",
      parameters: {
        type: "object",
        properties: { request: { type: "string", description: "The prayer request, in the person's own words." } },
        required: ["request"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "upcoming_events",
      description: "PHANET's upcoming events with dates, places, and event/registration links.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "find_chapter",
      description: "Find the PHANET chapter for a town or city the person names.",
      parameters: {
        type: "object",
        properties: { town: { type: "string", description: "Town or city, e.g. Obuasi or London." } },
        required: ["town"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "giving_options",
      description: "How to give to PHANET online, and the projects people can support.",
      parameters: { type: "object", properties: {} },
    },
  },
];

export type ToolContext = { waId: string; name: string | null };

/** Runs one tool call; always returns JSON for the model, never throws. */
export async function runElimTool(tool: string, args: Record<string, unknown>, ctx: ToolContext): Promise<unknown> {
  switch (tool) {
    case "save_prayer_request": {
      const request = typeof args.request === "string" ? args.request.trim() : "";
      if (!request) return { ok: false, error: "The request was empty." };
      await prisma.prayerRequest.create({
        data: { content: request.slice(0, 2000), name: ctx.name, phone: `+${ctx.waId}` },
      });
      track("prayer_request_submitted", null, { source: "whatsapp", has_name: !!ctx.name, has_phone: true });
      return { ok: true };
    }
    case "upcoming_events":
      return upcomingEvents();
    case "find_chapter":
      return findChapter(typeof args.town === "string" ? args.town : "");
    case "giving_options":
      return givingOptions();
    default:
      return { ok: false, error: `Unknown tool ${tool}` };
  }
}

async function upcomingEvents() {
  const now = new Date();
  const events = await prisma.event.findMany({
    where: { status: "PUBLISHED", OR: [{ date: { gte: now } }, { endDate: { gte: now } }] },
    orderBy: { date: "asc" },
    take: 6,
    select: {
      slug: true, title: true, date: true, endDate: true, time: true, location: true,
      registrationEnabled: true, registrationClosesAt: true, registrationUrl: true,
    },
  });
  if (!events.length) return { events: [], note: `No upcoming events are listed yet. Events page: ${SITE}/events` };
  const day = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Accra" });
  return {
    events: events.map((e) => {
      const open = e.registrationEnabled && (!e.registrationClosesAt || e.registrationClosesAt > now);
      return {
        title: e.title,
        when: `${day(e.date)}${e.endDate ? ` – ${day(e.endDate)}` : ""}, ${e.time}`,
        where: e.location,
        details: `${SITE}/events/${e.slug}`,
        register: open ? `${SITE}/events/${e.slug}/register` : (e.registrationUrl ?? null),
      };
    }),
  };
}

/**
 * Chapter names are "<Region> Chapter"; a region matches when it is or starts
 * with the chapter's region word ("Bono East" → Bono, "Central" → both Central
 * chapters). Unmatched Ghana regions go to the national team.
 */
export function chaptersForRegion(region: string, chapters: string[]): string[] {
  const r = region.toLowerCase();
  return chapters.filter((name) => {
    const base = name.replace(/\s+chapter$/i, "").toLowerCase();
    return r === base || r.startsWith(`${base} `) || base.startsWith(`${r} `);
  });
}

async function findChapter(town: string) {
  const newHere = `${SITE}/new-here`;
  const chapters = (
    await prisma.churchUnitOption.findMany({ where: { kind: "CHAPTER", isActive: true }, orderBy: { order: "asc" }, select: { name: true } })
  ).map((c) => c.name);
  const q = town.trim().toLowerCase();
  const city = q
    ? await prisma.city.findFirst({
        where: { isActive: true, searchText: { contains: q } },
        orderBy: { population: "desc" },
        select: { name: true, region: { select: { name: true } }, country: { select: { name: true } } },
      })
    : null;
  if (!city) {
    return { found: false, chapters, connect: newHere, note: "Town not found. Ask which region or country they are in." };
  }
  const inGhana = city.country.name === "Ghana";
  const matches = inGhana
    ? chaptersForRegion(city.region?.name ?? "", chapters)
    : chapters.filter((c) => /diaspora/i.test(c));
  return {
    found: true,
    town: city.name,
    region: city.region?.name ?? null,
    country: city.country.name,
    chapters: matches,
    note: matches.length
      ? `They can pick their chapter on ${newHere} and the chapter team will reach out.`
      : `No chapter is set up for that region yet; the national team will help them connect via ${newHere}.`,
  };
}

async function givingOptions() {
  const projects = await prisma.project.findMany({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, title: true },
  });
  return {
    give: `${SITE}/give`,
    note: "Give online by Mobile Money or card (Paystack). Monthly giving (card, signed in) is on the same page.",
    projects: projects.map((p) => ({ title: p.title, link: `${SITE}/projects/${p.id}` })),
    contact: APP_CONFIG.contactEmail,
  };
}
