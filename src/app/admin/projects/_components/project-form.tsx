"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createProject, deleteProject, updateProject } from "@/actions/projects";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Textarea } from "@/app/components/ui/textarea";
import { DeleteButton } from "@/app/admin/_components/delete-button";
import { ErrorBox, Field, OptionSelect, errorText } from "@/app/admin/_components/form-bits";
import { FUNDING_LABELS } from "@/app/admin/finance/_components/labels";

type Status = "ACTIVE" | "DISABLED" | "FULFILLED";
type FundingMode = keyof typeof FUNDING_LABELS;

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "FULFILLED", label: "Fulfilled" },
  { value: "DISABLED", label: "Disabled" },
];

/** Create a project (no `project`) or edit one. */
export function ProjectForm({
  project,
}: {
  project?: { id: string; title: string; description: string; targetAmount: number; fundingMode: FundingMode; status: Status };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [v, setV] = useState({
    title: project?.title ?? "",
    description: project?.description ?? "",
    targetAmount: project ? String(project.targetAmount) : "",
    fundingMode: project?.fundingMode ?? ("MULTI_CONTRIBUTOR" as FundingMode),
    status: project?.status ?? ("ACTIVE" as Status),
  });
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setSaved(false);
    setV((p) => ({ ...p, [k]: val }));
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const targetAmount = Number(v.targetAmount.replace(/,/g, ""));
    if (!(targetAmount > 0)) {
      setError("Enter a target amount above zero.");
      return;
    }
    startTransition(async () => {
      try {
        if (project) {
          await updateProject({ id: project.id, ...v, targetAmount });
          setSaved(true);
          router.refresh();
        } else {
          const res = await createProject({ ...v, targetAmount });
          // Images come next: a project with none looks empty on the public page.
          router.push(`/admin/projects/${res.project.id}?tab=images`);
        }
      } catch (err) {
        setError(errorText(err, "That didn't save. Check the entries and try again."));
      }
    });
  }

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-4">
      <Field label="Title" required>
        <Input value={v.title} onChange={(e) => set("title", e.target.value)} required minLength={3} maxLength={200} />
      </Field>
      <Field label="Description" required hint="Shown on the project's public page.">
        <Textarea value={v.description} onChange={(e) => set("description", e.target.value)} required minLength={10} rows={6} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Target amount (GH₵)" required>
          <Input inputMode="decimal" value={v.targetAmount} onChange={(e) => set("targetAmount", e.target.value)} placeholder="0.00" required />
        </Field>
        <Field label="Funded by" required>
          <OptionSelect
            value={v.fundingMode}
            onChange={(x) => set("fundingMode", x as FundingMode)}
            options={Object.entries(FUNDING_LABELS).map(([value, label]) => ({ value, label }))}
            placeholder="Choose"
          />
        </Field>
        <Field label="Status" required>
          <OptionSelect
            value={v.status}
            onChange={(x) => set("status", x as Status)}
            options={project ? STATUS_OPTIONS : STATUS_OPTIONS.filter((o) => o.value !== "FULFILLED")}
            placeholder="Choose"
          />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">Only active projects are listed on the public Projects page.</p>
      <ErrorBox error={error} />
      <div className="flex items-center justify-end gap-3 border-t pt-4">
        {saved && (
          <p role="status" className="mr-auto text-sm text-muted-foreground">
            Saved.
          </p>
        )}
        {!project && (
          <Button type="button" variant="outline" asChild>
            <Link href="/admin/projects">Cancel</Link>
          </Button>
        )}
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {project ? "Save changes" : "Create project"}
        </Button>
      </div>
    </form>
  );
}

/** The delete row at the foot of the Details tab. */
export function DeleteProject({ id, title, pledges }: { id: string; title: string; pledges: number }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-destructive/30 p-4">
      <div className="max-w-prose text-sm">
        <p className="font-medium">Delete this project</p>
        <p className="text-muted-foreground">
          Removes the project, its images, its updates and its {pledges.toLocaleString("en-GB")}{" "}
          {pledges === 1 ? "pledge" : "pledges"}. Income already recorded stays in the ledger. To take it off the public
          site and keep the records, set the status to Disabled.
        </p>
      </div>
      <DeleteButton
        title={`Delete "${title}"?`}
        description="Its pledges, images and updates are deleted with it. This can't be undone."
        onDelete={async () => {
          const res = await deleteProject(id);
          router.push("/admin/projects");
          return res;
        }}
      />
    </div>
  );
}
