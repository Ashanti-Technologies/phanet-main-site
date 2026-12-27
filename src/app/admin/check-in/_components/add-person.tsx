"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { addWalkIn } from "@/actions/check-in";
import type { WalkInInput } from "@/lib/schemas/check-in.schema";
import { Button } from "@/app/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/app/components/ui/dialog";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { Checkbox } from "@/app/components/animate-ui/components/radix/checkbox";

type Props = {
  serviceId: string;
  initialName: string;
  initialPhone: string;
  /** Time from a paper sheet; null = now */
  at: number | null;
  onClose: () => void;
  onMatch: (p: { id: string; name: string }) => void;
  onDone: () => void;
};

/** Someone who isn't registered: just enough to count them, and check them in. */
export function AddPerson({ serviceId, initialName, initialPhone, at, onClose, onMatch, onDone }: Props) {
  const [openedAt] = useState(() => Date.now()); // they reached the desk now, not when the form is finished
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [gender, setGender] = useState("");
  const [ageGroup, setAgeGroup] = useState("ADULT");
  const [messagesOk, setMessagesOk] = useState(false);
  const [match, setMatch] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(isNew: boolean) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await addWalkIn({
          serviceId,
          fullName: name,
          phone,
          gender: gender as WalkInInput["gender"],
          ageGroup: ageGroup as WalkInInput["ageGroup"],
          messagesOk,
          isNew,
          ago: Math.max(0, Date.now() - (at ?? openedAt)),
        });
        if (!res) return; // signed out
        if (!res.success) setError(res.error);
        else if ("match" in res.data) setMatch(res.data.match);
        else onDone();
      } catch {
        setError("No connection, so they're not saved yet. Try again in a moment.");
      }
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent>
        {match ? (
          <>
            <DialogHeader>
              <DialogTitle>Is this {match.name}?</DialogTitle>
              <DialogDescription>That phone number is already in our records under this name.</DialogDescription>
            </DialogHeader>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" className="h-11" disabled={pending} onClick={() => save(true)}>
                No, add {name.trim().split(/\s+/)[0]} as new
              </Button>
              <Button
                className="h-11"
                disabled={pending}
                onClick={() => {
                  onMatch(match);
                  onDone();
                }}
              >
                Yes, check them in
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save(false);
            }}
          >
            <DialogHeader>
              <DialogTitle>Add a new person</DialogTitle>
              <DialogDescription>They&apos;ll be checked in without a booking.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="wi-name">Full name</Label>
              <Input id="wi-name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="off" className="h-11" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="wi-gender">Gender</Label>
                <Select value={gender} onValueChange={setGender}>
                  <SelectTrigger id="wi-gender" className="h-11 w-full">
                    <SelectValue placeholder="Choose" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FEMALE">Female</SelectItem>
                    <SelectItem value="MALE">Male</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wi-age">Age group</Label>
                <Select value={ageGroup} onValueChange={setAgeGroup}>
                  <SelectTrigger id="wi-age" className="h-11 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ADULT">Adult</SelectItem>
                    <SelectItem value="TEEN">Teen</SelectItem>
                    <SelectItem value="CHILD">Child</SelectItem>
                    <SelectItem value="INFANT">Infant</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wi-phone">Phone{ageGroup !== "ADULT" && " (optional)"}</Label>
              <Input
                id="wi-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required={ageGroup === "ADULT"}
                autoComplete="off"
                className="h-11"
              />
            </div>
            <Label className="items-start gap-3 font-normal">
              <Checkbox checked={messagesOk} onCheckedChange={(v) => setMessagesOk(v === true)} className="mt-0.5" />
              They&apos;re happy to get messages from us
            </Label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" className="h-11" disabled={pending || !gender}>
                {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Add and check in
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
