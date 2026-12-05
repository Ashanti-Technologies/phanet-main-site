// Shared by member and household queries: contact fields need members.contact.

export type ContactScope = "all" | string[];

/** Whether contact details of a member in `unitIds` are visible under `scope`. */
export function contactVisible(scope: ContactScope, unitIds: string[]) {
  return scope === "all" || unitIds.some((u) => scope.includes(u));
}

/**
 * Blank contact fields the viewer may not see (members.contact). Done on the
 * server so the values never reach the browser.
 */
export function redactContact<
  T extends {
    email: string | null;
    phone: string | null;
    whatsapp: string | null;
    addressLine: string | null;
    units: { unitId: string }[];
    user: { id: string; email: string } | null;
  },
>(member: T, scope: ContactScope): T & { contactHidden: boolean } {
  if (contactVisible(scope, member.units.map((u) => u.unitId))) {
    return { ...member, contactHidden: false };
  }
  return {
    ...member,
    email: null,
    phone: null,
    whatsapp: null,
    addressLine: null,
    user: member.user && { ...member.user, email: "" },
    contactHidden: true,
  };
}
