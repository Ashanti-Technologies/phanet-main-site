import Link from "next/link";
import { Tabs, TabsList, TabsTrigger } from "@/app/components/ui/tabs";

export type FilterTab = { value: string; label: string; href: string; count?: number };

/**
 * A filter that lives in the URL, drawn as tabs: each tab is a link, and the
 * page decides which one is current. Arrow keys move focus; Enter follows.
 */
export function FilterTabs({ value, tabs, label }: { value: string; tabs: FilterTab[]; label: string }) {
  return (
    <Tabs value={value} activationMode="manual" className="max-w-full overflow-x-auto">
      <TabsList aria-label={label}>
        {tabs.map((t) => (
          <TabsTrigger key={t.value} value={t.value} asChild className="px-3">
            <Link href={t.href} scroll={false}>
              {t.label}
              {t.count !== undefined && (
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{t.count.toLocaleString("en-GB")}</span>
              )}
            </Link>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
