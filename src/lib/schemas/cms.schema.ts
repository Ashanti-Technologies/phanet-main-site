import { z } from "zod";
import {
  eventRegistrationFieldsSchema,
  eventTypeSchema,
} from "./event-registration.schema";

export const publishStatusSchema = z.enum(["DRAFT", "PUBLISHED"]);

export const optionalUrlSchema = z
  .url("Must be a valid URL")
  .trim()
  .or(z.literal(""))
  .optional();

export const slugSchema = z
  .string()
  .trim()
  .min(2, "Slug is required")
  .max(120)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use lowercase letters, numbers, and hyphens only",
  );

export const richTextSchema = z.object({
  bodyJson: z.unknown().optional(),
  bodyHtml: z.string().trim().min(1, "Content is required"),
});

export const eventPaymentModeSchema = z.enum(["FREE", "DISPLAY_ONLY", "PAY_AT_EVENT", "ONLINE"]);

export const eventPriceTierSchema = z.object({
  /** Existing tier id; omitted for new tiers. */
  id: z.string().optional(),
  name: z.string().trim().min(1, "Give each price a name").max(80),
  description: z.string().trim().max(200).optional(),
  amount: z.coerce
    .number({ error: "Enter a price" })
    .min(0, "Prices can't be negative")
    .max(1_000_000)
    .transform((n) => Math.round(n * 100) / 100),
});

/** Fee settings rules, shared by the admin form (client) and saveEvent (server). */
export function feeSettingsError(input: {
  paymentMode: z.infer<typeof eventPaymentModeSchema>;
  registrationEnabled: boolean;
  feeFundId?: string | null;
  priceTiers: { name: string }[];
}): string | null {
  const { paymentMode, priceTiers } = input;
  if (paymentMode === "FREE") return null;
  if (priceTiers.length === 0) return "Add at least one price";
  const names = priceTiers.map((t) => t.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) return "Each price needs a different name";
  if (paymentMode === "DISPLAY_ONLY") return null;
  if (!input.registrationEnabled) return "Turn on website registration to collect fees";
  if (!input.feeFundId) return "Pick the fund these fees are recorded in";
  return null;
}

export const eventUpsertSchema = richTextSchema.extend({
  id: z.cuid().optional(),
  slug: slugSchema,
  title: z.string().trim().min(3).max(200),
  category: z.enum(["national", "regional", "university-chapter", "diaspora"]),
  date: z.coerce.date(),
  endDate: z.coerce.date().optional().nullable(),
  time: z.string().trim().min(1).max(80),
  location: z.string().trim().min(2).max(160),
  address: z.string().trim().optional(),
  description: z.string().trim().min(10),
  isFeatured: z.boolean().default(false),
  registrationUrl: optionalUrlSchema,
  imageUrl: optionalUrlSchema,
  imagePublicId: z.string().trim().optional(),
  imageAlt: z.string().trim().optional(),
  headerImageUrl: optionalUrlSchema,
  headerImagePublicId: z.string().trim().optional(),
  status: publishStatusSchema.default("DRAFT"),
  type: eventTypeSchema.default("MEETING"),
  registrationEnabled: z.boolean().default(false),
  allowOnline: z.boolean().default(false),
  shareMessage: z.string().trim().max(1000).optional().nullable(),
  /** Empty = the event_reminder_* templates in Messages → Templates. */
  reminderSms: z.string().trim().max(1000).optional().nullable(),
  reminderEmail: z.string().trim().max(10_000).optional().nullable(),
  /** Minutes before the start; empty = no reminders in the calendar file. */
  calendarReminders: z.array(z.number().int().min(1).max(43200)).max(6).default([10080, 1440]),
  registrationClosesAt: z.coerce.date().optional().nullable(),
  registrationFields: eventRegistrationFieldsSchema.default([]),
  paymentMode: eventPaymentModeSchema.default("FREE"),
  feeFundId: z.string().optional().nullable(),
  priceTiers: z.array(eventPriceTierSchema).max(30).default([]),
});

export const contentPageUpsertSchema = richTextSchema.extend({
  id: z.cuid().optional(),
  slug: slugSchema,
  title: z.string().trim().min(3).max(200),
  summary: z.string().trim().optional(),
  seoTitle: z.string().trim().optional(),
  seoDescription: z.string().trim().optional(),
  imageUrl: optionalUrlSchema,
  imagePublicId: z.string().trim().optional(),
  imageAlt: z.string().trim().optional(),
  status: publishStatusSchema.default("DRAFT"),
});

export const homepageSectionUpsertSchema = richTextSchema.extend({
  id: z.cuid().optional(),
  key: slugSchema,
  eyebrow: z.string().trim().optional(),
  title: z.string().trim().min(3).max(200),
  ctaLabel: z.string().trim().optional(),
  ctaHref: z.string().trim().optional(),
  imageUrl: optionalUrlSchema,
  imagePublicId: z.string().trim().optional(),
  imageAlt: z.string().trim().optional(),
  order: z.coerce.number().int().min(0).default(0),
  status: publishStatusSchema.default("DRAFT"),
});

export const testimonialUpsertSchema = z.object({
  id: z.cuid().optional(),
  name: z.string().trim().min(2).max(100),
  role: z.string().trim().max(120).optional(),
  quote: z.string().trim().min(10).max(600),
  imageUrl: optionalUrlSchema,
  imagePublicId: z.string().trim().optional(),
  order: z.coerce.number().int().min(0).default(0),
  status: publishStatusSchema.default("DRAFT"),
});

export const sermonFeatureUpsertSchema = z.object({
  id: z.cuid().optional(),
  videoId: z.string().trim().min(3),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().optional(),
  thumbnailUrl: optionalUrlSchema,
  videoUrl: z.string().trim().url("Must be a valid URL"),
  publishedAt: z.coerce.date().optional().nullable(),
  isFeatured: z.boolean().default(false),
  order: z.coerce.number().int().min(0).default(0),
  status: publishStatusSchema.default("DRAFT"),
});

export const mediaAssetCreateSchema = z.object({
  url: z.url("Must be a valid URL").trim(),
  publicId: z.string().trim().min(1),
  altText: z.string().trim().min(1, "Alt text is required"),
  caption: z.string().trim().optional(),
  ownerType: z.string().trim().optional(),
  ownerId: z.string().trim().optional(),
});

export type PublishStatusInput = z.infer<typeof publishStatusSchema>;
export type EventUpsertInput = z.input<typeof eventUpsertSchema>;
export type ContentPageUpsertInput = z.input<typeof contentPageUpsertSchema>;
export type HomepageSectionUpsertInput = z.input<
  typeof homepageSectionUpsertSchema
>;
export type TestimonialUpsertInput = z.input<typeof testimonialUpsertSchema>;
export type SermonFeatureUpsertInput = z.input<
  typeof sermonFeatureUpsertSchema
>;
export type MediaAssetCreateInput = z.input<typeof mediaAssetCreateSchema>;
