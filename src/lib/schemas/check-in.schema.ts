import { z } from "zod";

export const AGE_GROUPS = ["ADULT", "TEEN", "CHILD", "INFANT"] as const;

const id = z.string().min(1).max(64);
const ageGroup = z.enum(AGE_GROUPS);

export const checkInPeopleSchema = z.object({
  serviceId: id,
  people: z
    .array(z.object({ memberId: id, ago: z.number().min(0).optional(), ageGroup: ageGroup.nullish() }))
    .min(1)
    .max(100),
});
export type CheckInPeopleInput = z.input<typeof checkInPeopleSchema>;

export const walkInSchema = z
  .object({
    serviceId: id,
    fullName: z.string().trim().min(2, "Enter their name").max(120),
    phone: z.string().trim().max(30).default(""),
    gender: z.enum(["MALE", "FEMALE"], { message: "Choose a gender" }),
    ageGroup: z.enum(AGE_GROUPS, { message: "Choose an age group" }),
    /** They agreed to get messages from us */
    messagesOk: z.boolean().default(false),
    /** Staff said the person found by phone is someone else */
    isNew: z.boolean().default(false),
    ago: z.number().min(0).optional(),
  })
  .refine((v) => v.phone.replace(/\D/g, "").length >= 9 || (!v.phone && v.ageGroup !== "ADULT"), {
    path: ["phone"],
    message: "Enter a phone number with at least 9 digits (children and teens can leave it blank)",
  });
export type WalkInInput = z.input<typeof walkInSchema>;

export const headcountSchema = z.object({
  serviceId: id,
  count: z.number().int().min(0).max(100_000),
  /** The number on their screen; someone else's newer one is never replaced unseen */
  replacing: z.number().int().nullable(),
});

const when = z.coerce.date();
export const eventSessionSchema = z
  .object({ id: id.optional(), eventId: id, title: z.string().trim().min(1, "Give the session a name").max(200), date: when, endsAt: when })
  .refine((v) => v.endsAt > v.date, { path: ["endsAt"], message: "The end must be after the start" })
  .refine((v) => v.endsAt.getTime() - v.date.getTime() <= 24 * 3600_000, { path: ["endsAt"], message: "A session can't be longer than a day" });
export type EventSessionInput = z.input<typeof eventSessionSchema>;

export const selfLookupSchema = z.object({
  code: z.string().max(12),
  place: z.enum(["arrive", "hall"]),
  /** A name or phone number; left out = use their login */
  search: z.string().max(120).optional(),
});
export const selfCheckInSchema = selfLookupSchema.extend({
  serviceId: id,
  memberIds: z.array(id).min(1).max(50),
  /** "2026-12-29T16:30" in Ghana time; left out = now. Arrival only. */
  arrivedAt: z.string().max(16).optional(),
});
