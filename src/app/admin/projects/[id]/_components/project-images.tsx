"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Image from "@/app/components/remote-image";
import type { CldUploadWidgetProps } from "next-cloudinary";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { addProjectImage, deleteProjectImage } from "@/actions/images";
import { ConfirmDelete } from "@/app/components/confirm-delete";
import { Button } from "@/app/components/ui/button";
import { ErrorBox } from "@/app/admin/_components/form-bits";

const CldUploadWidget = dynamic<CldUploadWidgetProps>(
  () => import("next-cloudinary").then((mod) => mod.CldUploadWidget),
  { ssr: false },
);

const CLOUDINARY_UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET?.trim();

type ProjectImage = { id: string; url: string; publicId: string; order: number };

export function ProjectImages({ projectId, title, initial }: { projectId: string; title: string; initial: ProjectImage[] }) {
  const [images, setImages] = useState(initial);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUploadSuccess(info: { secure_url: string; public_id: string }) {
    setIsSaving(true);
    setError(null);
    try {
      const response = await addProjectImage({ projectId, url: info.secure_url, publicId: info.public_id });
      if (response.success && response.image) setImages((imgs) => [...imgs, response.image]);
      else setError("The image uploaded but wasn't added to the project. Try again.");
    } catch (err) {
      console.error("Failed to save project image:", err);
      setError("The image uploaded but wasn't added to the project. Try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {images.length === 0
          ? "No images yet. The first one you add becomes the cover on the public page."
          : "Shown on the public page in this order. The first is the cover."}
      </p>
      <ErrorBox error={error} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {images.map((image, i) => (
          <div key={image.id} className="relative aspect-video overflow-hidden rounded-lg border bg-muted">
            <Image src={image.url} alt={`${title}, image ${i + 1}`} fill className="object-cover" sizes="(min-width: 1024px) 33vw, 100vw" />
            <div className="absolute right-2 top-2">
              <ConfirmDelete
                trigger={
                  <Button variant="secondary" size="icon" aria-label={`Delete image ${i + 1}`}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                }
                title="Delete this image?"
                description="It is removed from the public page straight away."
                confirmLabel="Delete image"
                onConfirm={async () => {
                  const res = await deleteProjectImage(image.id);
                  setImages((imgs) => imgs.filter((img) => img.id !== image.id));
                  return res;
                }}
              />
            </div>
          </div>
        ))}

        {CLOUDINARY_UPLOAD_PRESET ? (
          <CldUploadWidget
            uploadPreset={CLOUDINARY_UPLOAD_PRESET}
            signatureEndpoint="/api/sign-cloudinary-params"
            onSuccess={(result) => handleUploadSuccess((result as { info: { secure_url: string; public_id: string } }).info)}
            onError={() => setError("The upload didn't finish. Check the file and try again.")}
          >
            {({ open }) => (
              <button
                type="button"
                onClick={() => open()}
                disabled={isSaving}
                className="flex aspect-video flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-sm text-muted-foreground transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isSaving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
                {isSaving ? "Adding…" : "Add image"}
              </button>
            )}
          </CldUploadWidget>
        ) : (
          <p className="flex aspect-video items-center justify-center rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            Image uploads aren&apos;t set up on this site yet. Ask whoever maintains it.
          </p>
        )}
      </div>
    </div>
  );
}
