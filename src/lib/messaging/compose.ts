import type { Prisma } from "@/app/generated/prisma/client";
import type { SegmentInput } from "@/lib/schemas/message.schema";
import { plainTextToHtml } from "@/lib/rich-text";

// Pure pieces of a bulk send, shared by the compose screen and the send
// action. Self-check: pnpm tsx scripts/messages-check.ts

/** Members a bulk message never reaches unless that status is picked on purpose. */
export const NOT_CONTACTED = ["DECEASED", "TRANSFERRED", "INACTIVE"] as const;

function ageBucketRange(bucket: SegmentInput["ageBucket"], now = new Date()) {
  if (!bucket) return undefined;
  const y = (n: number) => new Date(now.getFullYear() - n, now.getMonth(), now.getDate());
  switch (bucket) {
    case "under18":
      return { gte: y(18) };
    case "18-29":
      return { gte: y(30), lt: y(18) };
    case "30-49":
      return { gte: y(50), lt: y(30) };
    case "50-69":
      return { gte: y(70), lt: y(50) };
    case "70plus":
      return { lt: y(70) };
  }
}

/** Who a segment reaches on a channel. No status chosen = everyone still with us. */
export function segmentWhere(segment: SegmentInput, channel: "EMAIL" | "SMS"): Prisma.MemberWhereInput {
  const where: Prisma.MemberWhereInput = {};
  if (segment.q) {
    where.OR = [
      { fullName: { contains: segment.q, mode: "insensitive" } },
      { preferredName: { contains: segment.q, mode: "insensitive" } },
      { email: { contains: segment.q, mode: "insensitive" } },
      { phone: { contains: segment.q } },
    ];
  }
  where.status = segment.status ? segment.status : { notIn: [...NOT_CONTACTED] };
  if (segment.unitId) where.units = { some: { unitId: segment.unitId } };
  if (segment.tagId) where.tags = { some: { tagId: segment.tagId } };
  const dob = ageBucketRange(segment.ageBucket);
  if (dob) where.dob = dob;

  if (channel === "EMAIL") {
    where.email = { not: null };
    if (segment.respectPreferences) where.notifyByEmail = true;
  } else {
    where.phone = { not: null };
    if (segment.respectPreferences) where.notifyBySms = true;
  }
  return where;
}

/** The `{{variables}}` a bulk message can use, for one member. */
export function memberVars(m: { fullName: string; preferredName: string | null; unitName?: string | null }) {
  return {
    firstName: (m.preferredName ?? m.fullName).split(" ")[0] ?? "",
    fullName: m.fullName,
    preferredName: m.preferredName ?? m.fullName,
    unitName: m.unitName ?? "",
  };
}

export const MEMBER_VARIABLES = ["firstName", "fullName", "unitName"];

// Real markup, not a stray "<" or "<soon>" in typed text.
const BLOCK_TAG = /<\/?(p|br|div|ul|ol|li|h[1-6]|table|tr|td|th|img|hr|blockquote)\b[^>]*>/i;
const INLINE_TAG = /<\/?(span|a|b|strong|i|em|u)\b[^>]*>/i;

/**
 * A typed email body as the HTML that goes inside the branded shell: plain
 * text keeps its paragraphs and line breaks; a body laid out with tags
 * (older templates) passes through untouched. Typed text with only a bold
 * word or a link keeps those tags and still gets its paragraphs.
 */
export function emailBodyHtml(body: string): string {
  if (BLOCK_TAG.test(body)) return body;
  if (!INLINE_TAG.test(body)) return plainTextToHtml(body);
  return body
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

const GSM =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXTENDED = "^{}\\[~]|€"; // two characters each

/** How a text is billed: 160 characters (153 each once split), or 70 / 67 with any non-GSM character. */
export function smsSegments(text: string): { length: number; segments: number; unicode: boolean } {
  let length = 0;
  let unicode = false;
  for (const ch of text) {
    if (GSM.includes(ch)) length += 1;
    else if (GSM_EXTENDED.includes(ch)) length += 2;
    else {
      unicode = true;
      break;
    }
  }
  if (unicode) length = text.length; // UTF-16 units, which is what carriers count
  const [single, multi] = unicode ? [70, 67] : [160, 153];
  return { length, unicode, segments: length === 0 ? 0 : length <= single ? 1 : Math.ceil(length / multi) };
}

export const CHANNEL_LABEL: Record<"EMAIL" | "SMS", string> = { EMAIL: "Email", SMS: "SMS" };
