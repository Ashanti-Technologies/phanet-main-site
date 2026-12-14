import { cookies } from "next/headers";
import Link from "next/link";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { APP_CONFIG } from "@/constants";
import { ASK_BAR_COOKIE } from "@/app/admin/_components/ask-bar-cookie";
import { ROUTE_NEEDS } from "@/app/admin/_components/admin-routes";
import { askSuggestions } from "@/lib/admin-ask";
import { can, getAbilityContext, requirePermission } from "@/lib/auth-guard";
import { prisma } from "@/lib/database";
import { formatDateMedium } from "@/lib/format";
import { LINK_DAYS, linkExpiresAt, liveLinkWhere } from "@/lib/whatsapp-admin";
import { AskBarSetting } from "./_components/ask-bar-setting";
import { WhatsAppLink } from "./_components/whatsapp-link";

const mask = (waId: string) => `+${waId.slice(0, 3)} ••• ${waId.slice(-4)}`;

const ORG_SETTINGS = [
  { href: "/admin/users", name: "Admin access", about: "Who can use the admin site, and with which roles." },
  { href: "/admin/settings/church-units", name: "Church units", about: "Chapters, departments and other units." },
  { href: "/admin/settings/tags", name: "Tags", about: "Labels for grouping members." },
  { href: "/admin/settings/integrations", name: "Integrations", about: "SMS and messaging providers." },
  { href: "/admin/settings/audit", name: "Audit log", about: "Who changed what, and when." },
];

export default async function AdminSettingsPage() {
  const session = await requirePermission("access", "AdminPanel");
  const ctx = await getAbilityContext();
  const askAvailable = askSuggestions(ctx).length > 0;
  const [mine, allowed, cookieStore] = await Promise.all([
    prisma.whatsAppContact.findFirst({
      where: { ...liveLinkWhere(), userId: session.user.id },
      select: { waId: true, linkedAt: true },
    }),
    Promise.all(ORG_SETTINGS.map((s) => can(...ROUTE_NEEDS[s.href]))),
    cookies(),
  ]);
  const org = ORG_SETTINGS.filter((_, i) => allowed[i]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Your own preferences, and the organisation settings you can manage.</p>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Your preferences</h2>
        {askAvailable && <AskBarSetting visible={cookieStore.get(ASK_BAR_COOKIE)?.value !== "off"} />}
        <WhatsAppLink
          linked={
            mine?.linkedAt
              ? { number: mask(mine.waId), expires: formatDateMedium(linkExpiresAt(mine.linkedAt)) }
              : null
          }
          botUrl={APP_CONFIG.whatsappUrl}
          previewing={!!ctx.preview}
          days={LINK_DAYS}
        />
        <Link
          href="/auth/two-factor-setup"
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-sm transition-colors hover:bg-muted/50"
        >
          <span className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
            <span>
              <span className="font-medium">Two-factor authentication</span>
              <span className="block text-muted-foreground">Set up or change the second step you use to sign in.</span>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
      </section>

      {org.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Organisation</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {org.map((s) => (
              <Link
                key={s.href}
                href={s.href}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-sm transition-colors hover:bg-muted/50"
              >
                <span>
                  <span className="font-medium">{s.name}</span>
                  <span className="block text-muted-foreground">{s.about}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
