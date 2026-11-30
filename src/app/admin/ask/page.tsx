import Link from "next/link";
import { askSuggestions } from "@/lib/admin-ask";
import { getAbilityContext, requirePermission } from "@/lib/auth-guard";
import { AskChat } from "./_components/ask-chat";

export default async function AdminAskPage() {
  await requirePermission("access", "AdminPanel");
  const suggestions = askSuggestions(await getAbilityContext());

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Ask</h1>
        <p className="text-sm text-muted-foreground">
          {suggestions.length
            ? `Questions and breakdowns about ${suggestions.map((s) => s.label.toLowerCase()).join(", ")}. Read-only.`
            : "Your access doesn't include any data Ask can look up yet."}{" "}
          Floating bar and WhatsApp are in{" "}
          <Link href="/admin/settings" className="underline underline-offset-2 hover:text-foreground">
            Settings
          </Link>
          .
        </p>
      </div>
      <AskChat suggestions={suggestions.map((s) => s.example)} />
    </div>
  );
}
