import { z } from "zod";

const optionalDate = z
  .union([z.string(), z.date()])
  .optional()
  .nullable()
  .transform((v) => {
    if (!v) return null;
    const d = v instanceof Date ? v : new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  });

const optionalString = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null));

export const memberBaseFields = {
  fullName: z.string().trim().min(1, "Name is required").max(200),
  preferredName: optionalString,
  dob: optionalDate,
  gender: z.enum(["MALE", "FEMALE"]).optional().nullable(),
  maritalStatus: z
    .enum(["SINGLE", "MARRIED", "WIDOWED", "DIVORCED"])
    .optional()
    .nullable(),
  email: z
    .string()
    .trim()
    .email()
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  phone: optionalString,
  whatsapp: optionalString,
  addressLine: optionalString,
  city: optionalString,
  cityId: optionalString,
  countryId: optionalString,
  regionId: optionalString,
  region: optionalString,
  country: z.string().trim().default("Ghana").optional().nullable(),
  occupation: optionalString,
  photoUrl: optionalString,
  photoPublicId: optionalString,
  salvationDate: optionalDate,
  baptismDate: optionalDate,
  weddingAnniversary: optionalDate,
  joinDate: optionalDate,
  status: z
    .enum([
      "VISITOR",
      "PENDING_APPROVAL",
      "REGULAR",
      "MEMBER",
      "INACTIVE",
      "TRANSFERRED",
      "DECEASED",
    ])
    .default("VISITOR"),
  notes: optionalString,
  notifyByEmail: z.coerce.boolean().default(true),
  notifyBySms: z.coerce.boolean().default(true),
  /** Recorded consent; stored per number in whatsapp_contact, not on the member. */
  notifyByWhatsapp: z.boolean().optional(),
  householdId: optionalString,
  unitIds: z.array(z.string().min(1)).default([]),
  tagIds: z.array(z.string().min(1)).default([]),
};

export const memberCreateSchema = z.object(memberBaseFields);
export const memberUpdateSchema = z
  .object({ id: z.string().min(1) })
  .extend(memberBaseFields);

export type MemberCreateInput = z.input<typeof memberCreateSchema>;
export type MemberUpdateInput = z.input<typeof memberUpdateSchema>;

export const MEMBER_STATUSES = [
  "VISITOR",
  "PENDING_APPROVAL",
  "REGULAR",
  "MEMBER",
  "INACTIVE",
  "TRANSFERRED",
  "DECEASED",
] as const;
export const AGE_BUCKETS = ["under18", "18-29", "30-49", "50-69", "70plus"] as const;

// Multi-select filters; an invalid value in the URL just means "no filter".
export const memberListFilterSchema = z.object({
  q: z.string().trim().optional(),
  householdId: z.string().optional(),
  /** Country id, or "none" for members with no country (Analytics map links). */
  countryId: z.string().optional(),
  regionId: z.string().optional(),
  units: z.array(z.string()).catch([]).default([]),
  tags: z.array(z.string()).catch([]).default([]),
  status: z.array(z.enum(MEMBER_STATUSES)).catch([]).default([]),
  age: z.array(z.enum(AGE_BUCKETS)).catch([]).default([]),
  sort: z
    .object({ id: z.enum(["name", "joinDate"]), desc: z.boolean() })
    .nullish()
    .catch(null),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

export type MemberListFilter = z.infer<typeof memberListFilterSchema>;

export const tagCreateSchema = z.object({
  label: z.string().trim().min(1).max(60),
  color: optionalString,
});

export const tagUpdateSchema = tagCreateSchema.extend({
  id: z.string().min(1),
});

export type TagCreateInput = z.input<typeof tagCreateSchema>;
export type TagUpdateInput = z.input<typeof tagUpdateSchema>;

export const householdCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  addressLine: optionalString,
  city: optionalString,
  region: optionalString,
  notes: optionalString,
});

export const householdUpdateSchema = householdCreateSchema.extend({
  id: z.string().min(1),
});

export type HouseholdCreateInput = z.input<typeof householdCreateSchema>;
export type HouseholdUpdateInput = z.input<typeof householdUpdateSchema>;
