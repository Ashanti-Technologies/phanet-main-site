import { getAbilityContext, requireSuperAdmin } from "@/lib/auth-guard";
import { prisma } from "@/lib/database";
import { formatDateMedium } from "@/lib/format";
import { LINK_DAYS, linkExpiresAt, liveLinkWhere } from "@/lib/whatsapp-admin";
import { WhatsAppLinksTable } from "./_components/whatsapp-links-table";

export default async function WhatsAppLinksPage() {
  await requireSuperAdmin();
  const [ctx, links] = await Promise.all([
    getAbilityContext(),
    prisma.whatsAppContact.findMany({
      where: liveLinkWhere(),
      orderBy: { linkedAt: "desc" },
      select: { waId: true, linkedAt: true, user: { select: { name: true, email: true } } },
    }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">WhatsApp links</h1>
        <p className="text-sm text-muted-foreground">
          Admins who can use Ask from WhatsApp. Each link lasts {LINK_DAYS} days; revoking cuts it off at once.
        </p>
      </div>
      <WhatsAppLinksTable
        previewing={!!ctx.preview}
        links={links.map((l) => ({
          id: l.waId,
          name: l.user?.name ?? "Unknown",
          email: l.user?.email ?? "",
          number: `+${l.waId.slice(0, 3)} ••• ${l.waId.slice(-4)}`,
          linked: l.linkedAt ? formatDateMedium(l.linkedAt) : "",
          expires: l.linkedAt ? formatDateMedium(linkExpiresAt(l.linkedAt)) : "",
        }))}
      />
    </div>
  );
}
