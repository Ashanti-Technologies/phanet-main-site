"use client";

import { useRouter } from "next/navigation";
import { Switch } from "@/app/components/animate-ui/components/radix/switch";
import { setAskBarVisible } from "@/app/admin/_components/ask-conversation";

/** Show or hide the floating Ask bar (per browser). */
export function AskBarSetting({ visible }: { visible: boolean }) {
  const router = useRouter();
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-sm">
      <span>
        <span className="font-medium">Floating Ask bar</span>
        <span className="block text-muted-foreground">
          Show the Ask bar at the bottom of every admin page (⌘J to jump to it). Also in your user menu.
        </span>
      </span>
      <Switch
        checked={visible}
        onCheckedChange={(on) => {
          setAskBarVisible(on);
          router.refresh();
        }}
      />
    </label>
  );
}
