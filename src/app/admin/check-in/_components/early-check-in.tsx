"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/app/components/animate-ui/components/radix/alert-dialog";

/** Asks before staff check someone in ahead of time. Never blocks: helpers do come early. */
export function EarlyCheckIn({
  open,
  title,
  starts,
  note,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  /** What hasn't started: the event, or one of its sessions */
  title: string;
  /** "Wed 30 Dec" */
  starts: string;
  note?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title} hasn&apos;t started yet. Check in anyway?</AlertDialogTitle>
          <AlertDialogDescription>
            It starts {starts}. Checking in now counts them as already here. {note}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Check in anyway</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
