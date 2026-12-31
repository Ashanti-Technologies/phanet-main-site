"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Image from "@/app/components/remote-image";
import type { CldUploadWidgetProps } from "next-cloudinary";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { createProofUpload, deleteProofUpload } from "@/actions/proof-uploads";
import { ConfirmDelete } from "@/app/components/confirm-delete";
import { Button } from "@/app/components/ui/button";
import { Textarea } from "@/app/components/ui/textarea";
import { ErrorBox, Field } from "@/app/admin/_components/form-bits";
import { formatDate } from "@/lib/format";

const CldUploadWidget = dynamic<CldUploadWidgetProps>(
  () => import("next-cloudinary").then((mod) => mod.CldUploadWidget),
  { ssr: false },
);

const CLOUDINARY_UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET?.trim();

type ProofUpload = { id: string; imageUrl: string; publicId: string; note: string | null; createdAt: Date | string };

/** Progress updates: a photo and a note, shown to givers on the project's public page. */
export function ProjectProofUploads({ projectId, proofs }: { projectId: string; proofs: ProofUpload[] }) {
  const [items, setItems] = useState(proofs);
  const [photo, setPhoto] = useState<{ imageUrl: string; publicId: string } | null>(null);
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    if (!photo) return;
    setIsSaving(true);
    setError(null);
    try {
      const result = await createProofUpload({ projectId, ...photo, note });
      setItems((its) => [result.proof, ...its]);
      setPhoto(null);
      setNote("");
    } catch (err) {
      console.error("Failed to publish progress update:", err);
      setError("The update wasn't published. Try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={publish} className="max-w-2xl space-y-4">
        <p className="text-sm text-muted-foreground">
          Show givers how the work is going: one photo and a short note, published on the project&apos;s public page.
        </p>
        {photo ? (
          <div className="space-y-2">
            <div className="relative aspect-video max-w-md overflow-hidden rounded-md border">
              <Image src={photo.imageUrl} alt="Photo chosen for this update" fill className="object-cover" sizes="28rem" />
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setPhoto(null)} disabled={isSaving}>
              Choose a different photo
            </Button>
          </div>
        ) : CLOUDINARY_UPLOAD_PRESET ? (
          <CldUploadWidget
            uploadPreset={CLOUDINARY_UPLOAD_PRESET}
            signatureEndpoint="/api/sign-cloudinary-params"
            onSuccess={(result) => {
              const info = (result as { info: { secure_url: string; public_id: string } }).info;
              setError(null);
              setPhoto({ imageUrl: info.secure_url, publicId: info.public_id });
            }}
            onError={() => setError("The upload didn't finish. Check the file and try again.")}
          >
            {({ open, isLoading }) => (
              <Button type="button" variant="outline" size="sm" onClick={() => open()}>
                {isLoading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-1.5 h-4 w-4" />}
                Choose a photo
              </Button>
            )}
          </CldUploadWidget>
        ) : (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Image uploads aren&apos;t set up on this site yet. Ask whoever maintains it.
          </p>
        )}
        <Field label="Note">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Foundation poured this week." />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" size="sm" disabled={!photo || isSaving}>
          {isSaving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
          Publish update
        </Button>
      </form>

      {items.length > 0 && (
        <ul className="grid gap-4 border-t pt-6 md:grid-cols-2 lg:grid-cols-3">
          {items.map((proof) => (
            <li key={proof.id} className="space-y-2">
              <div className="relative aspect-video overflow-hidden rounded-md border bg-muted">
                <Image
                  src={proof.imageUrl}
                  alt={proof.note || "Project progress photo"}
                  fill
                  className="object-cover"
                  sizes="(min-width: 1024px) 33vw, 100vw"
                />
              </div>
              {proof.note && <p className="text-sm">{proof.note}</p>}
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="tabular-nums">Published {formatDate(proof.createdAt)}</span>
                <ConfirmDelete
                  trigger={
                    <Button type="button" variant="ghost" size="icon" aria-label="Delete this update">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  }
                  title="Delete this progress update?"
                  description="It is removed from the public page straight away."
                  confirmLabel="Delete update"
                  onConfirm={async () => {
                    const res = await deleteProofUpload(proof.id);
                    setItems((its) => its.filter((item) => item.id !== proof.id));
                    return res;
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
