import { cookies } from "next/headers";
import { APP_CONFIG } from "@/constants";
import { ASK_BAR_COOKIE } from "@/app/admin/_components/ask-bar-cookie";
import { askSuggestions } from "@/lib/admin-ask";
import { getAbilityContext, requirePermission } from "@/lib/auth-guard";
import { prisma } from "@/lib/database";
import { formatDateMedium } from "@/lib/format";
import { isSuperAdmin } from "@/lib/rbac";
import { LINK_DAYS, linkExpiresAt, liveLinkWhere } from "@/lib/whatsapp-admin";
import { AskBarSetting } from "./_components/ask-bar-setting";
import { AskChat } from "./_components/ask-chat";
import { LinkedNumbers, WhatsAppLink } from "./_components/whatsapp-link";

const mask = (waId: string) => `+${waId.slice(0, 3)} ••• ${waId.slice(-4)}`;

export default async function AdminAskPage() {
  const session = await requirePermission("access", "AdminPanel");
  const ctx = await getAbilityContext();
  const live = liveLinkWhere();
  const suggestions = askSuggestions(ctx);
  // Super Admin check uses their real grants, not a "view as" preview.
  const superAdmin = isSuperAdmin({ userId: session.user.id, grants: ctx.preview ? [] : ctx.grants });
  const [mine, all] = await Promise.all([
    prisma.whatsAppContact.findFirst({ where: { ...live, userId: session.user.id }, select: { waId: true, linkedAt: true } }),
    superAdmin
      ? prisma.whatsAppContact.findMany({
          where: live,
          orderBy: { linkedAt: "desc" },
          select: { waId: true, linkedAt: true, user: { select: { name: true } } },
        })
      : Promise.resolve([]),
  ]);
  const expires = (d: Date | null) => (d ? formatDateMedium(linkExpiresAt(d)) : "");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Ask</h1>
        <p className="text-sm text-muted-foreground">
          {suggestions.length
            ? `Questions and breakdowns about ${suggestions.map((s) => s.label.toLowerCase()).join(", ")}. Read-only.`
            : "Your access doesn't include any data Ask can look up yet."}
        </p>
      </div>
      <AskChat suggestions={suggestions.map((s) => s.example)} />
      {suggestions.length > 0 && <AskBarSetting visible={(await cookies()).get(ASK_BAR_COOKIE)?.value !== "off"} />}
      <WhatsAppLink
        linked={mine ? { number: mask(mine.waId), expires: expires(mine.linkedAt) } : null}
        botUrl={APP_CONFIG.whatsappUrl}
        previewing={!!ctx.preview}
        days={LINK_DAYS}
      />
      {superAdmin && (
        <LinkedNumbers
          previewing={!!ctx.preview}
          links={all.map((c) => ({
            waId: c.waId,
            number: mask(c.waId),
            name: c.user?.name ?? "Unknown",
            expires: expires(c.linkedAt),
          }))}
        />
      )}
    </div>
  );
}
