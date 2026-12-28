"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, MoreHorizontal } from "lucide-react";
import { updateFollowUpTaskStatus } from "@/actions/pastoral";
import { Button } from "@/app/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/app/components/ui/dropdown-menu";
import { EmptyBox, errorText } from "@/app/admin/_components/form-bits";
import { StatusBadge, TONE_TEXT } from "@/app/admin/_components/status-badge";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type Status = "OPEN" | "DONE" | "CANCELLED";

type Task = {
  id: string;
  title: string;
  notes: string | null;
  dueAt: string | null;
  overdue: boolean;
  status: Status;
  member: { id: string; fullName: string; preferredName: string | null };
  from: string;
  firstVisit: boolean;
};

export function MyTasksList({ tasks, empty, canSeeMembers }: { tasks: Task[]; empty: string; canSeeMembers: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);

  async function setStatus(id: string, status: Status) {
    setBusy(id);
    setFailed(null);
    try {
      await updateFollowUpTaskStatus({ id, status });
      router.refresh();
    } catch (err) {
      setFailed({ id, message: errorText(err, "Couldn't update the task.") });
    } finally {
      setBusy(null);
    }
  }

  if (tasks.length === 0) return <EmptyBox>{empty}</EmptyBox>;

  return (
    <ul className="divide-y rounded-lg border bg-card">
      {tasks.map((task) => {
        const name = task.member.preferredName || task.member.fullName;
        const isBusy = busy === task.id;
        return (
          <li key={task.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className={cn("font-medium", task.status !== "OPEN" && "text-muted-foreground line-through")}>
                  {task.title}
                </h2>
                {task.overdue && <StatusBadge status="OVERDUE" label="Overdue" tone="danger" />}
                {task.firstVisit && <StatusBadge status="FIRST_VISIT" label="First visit" tone="info" />}
                {task.status !== "OPEN" && <StatusBadge status={task.status} tone={task.status === "DONE" ? "success" : "neutral"} />}
              </div>
              <p className="text-sm text-muted-foreground">
                {canSeeMembers ? (
                  <Link href={`/admin/members/${task.member.id}`} className="font-medium text-foreground hover:underline">
                    {name}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">{name}</span>
                )}
                {task.dueAt && (
                  <>
                    {" · "}
                    <span className={cn(task.overdue && TONE_TEXT.danger)}>due {formatDate(task.dueAt)}</span>
                  </>
                )}
                {" · "}from {task.from}
              </p>
              {task.notes && <p className="whitespace-pre-wrap pt-1 text-sm leading-6">{task.notes}</p>}
              {failed?.id === task.id && (
                <p role="alert" className="text-sm text-destructive">
                  {failed.message}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1">
              {task.status === "OPEN" ? (
                <>
                  <Button size="sm" variant="outline" disabled={isBusy} onClick={() => setStatus(task.id, "DONE")}>
                    {isBusy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Check className="mr-1.5 h-4 w-4" />}
                    Mark done
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`More for ${task.title}`}>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setStatus(task.id, "CANCELLED")}>
                        Cancel task
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : (
                <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => setStatus(task.id, "OPEN")}>
                  {isBusy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  Reopen
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
