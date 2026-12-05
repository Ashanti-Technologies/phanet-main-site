// Member category (MemberPhanetProfile.lifeStage). Shared by the profile and event registration.
export const LIFE_STAGES = [
  "WORKING_PROFESSIONAL",
  "TERTIARY_STUDENT",
  "SHS_STUDENT",
  "JHS_BASIC",
  "OTHER",
] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];

export const LIFE_STAGE_LABELS: Record<LifeStage, string> = {
  WORKING_PROFESSIONAL: "Working professional",
  TERTIARY_STUDENT: "Tertiary student",
  SHS_STUDENT: "SHS student",
  JHS_BASIC: "JHS / Basic school",
  OTHER: "Other",
};
