"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { updateMyNotifications } from "@/actions/member-portal";
import { Button } from "@/app/components/ui/button";
import { Label } from "@/app/components/ui/label";
import { Switch } from "@/app/components/ui/switch";

export function NotificationsForm({
  notifyByEmail,
  notifyBySms,
  whatsappNumber,
  notifyByWhatsapp,
}: {
  notifyByEmail: boolean;
  notifyBySms: boolean;
  /** The number WhatsApp messages would go to, or null if none is on file. */
  whatsappNumber: string | null;
  notifyByWhatsapp: boolean;
}) {
  const [email, setEmail] = useState(notifyByEmail);
  const [sms, setSms] = useState(notifyBySms);
  const [whatsapp, setWhatsapp] = useState(notifyByWhatsapp);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function save() {
    setMessage(null);
    startTransition(async () => {
      try {
        await updateMyNotifications({
          notifyByEmail: email,
          notifyBySms: sms,
          ...(whatsappNumber && { notifyByWhatsapp: whatsapp }),
        });
        setMessage("Notification preferences updated.");
      } catch (err) {
        setMessage(err instanceof Error ? err.message : "Update failed");
      }
    });
  }

  return (
    <div className="space-y-5">
      {message && (
        <div className="rounded-md border bg-muted p-3 text-sm text-muted-foreground">
          {message}
        </div>
      )}
      <div className="flex items-center justify-between rounded-md border p-4">
        <Label htmlFor="notifyByEmail">Email updates</Label>
        <Switch id="notifyByEmail" checked={email} onCheckedChange={setEmail} />
      </div>
      <div className="flex items-center justify-between rounded-md border p-4">
        <Label htmlFor="notifyBySms">SMS updates</Label>
        <Switch id="notifyBySms" checked={sms} onCheckedChange={setSms} />
      </div>
      <div className="flex items-center justify-between gap-4 rounded-md border p-4">
        <div className="space-y-1">
          <Label htmlFor="notifyByWhatsapp">WhatsApp updates</Label>
          <p className="text-xs text-muted-foreground">
            {whatsappNumber
              ? `Reminders and news on WhatsApp at ${whatsappNumber}. Reply STOP any time to turn them off.`
              : "Add a WhatsApp or phone number to your profile to turn this on."}
          </p>
        </div>
        <Switch
          id="notifyByWhatsapp"
          checked={whatsapp}
          onCheckedChange={setWhatsapp}
          disabled={!whatsappNumber}
        />
      </div>
      <Button onClick={save} disabled={isPending}>
        {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Save preferences
      </Button>
    </div>
  );
}
