"use client";

import { useState } from "react";
import { suggestEmail } from "@/lib/email-typo";
import { Button } from "@/app/components/ui/button";

/**
 * Email field state that stops the first submit of a misspelt provider
 * ("gamil.com") to ask. Submitting the same address again sends it as typed.
 */
export function useEmailTypo(initial = "") {
  const [email, setEmail] = useState(initial);
  const [asked, setAsked] = useState<string | null>(null);
  return {
    email,
    setEmail,
    suggestion: asked === email ? suggestEmail(email) : null,
    /** Call first in submit; true means "wait, we just asked". */
    pause() {
      if (asked === email || !suggestEmail(email)) return false;
      setAsked(email);
      return true;
    },
  };
}

export function EmailTypoHint({ typo }: { typo: ReturnType<typeof useEmailTypo> }) {
  const { suggestion } = typo;
  if (!suggestion) return null;
  return (
    <div role="alert" className="space-y-2 rounded-md border border-mikado-yellow/40 bg-mikado-yellow/10 p-3 text-sm">
      <p>
        Did you mean <strong className="break-all">{suggestion}</strong>? If
        not, continue and we&apos;ll use what you typed.
      </p>
      <Button type="button" size="sm" variant="outline" onClick={() => typo.setEmail(suggestion)}>
        Yes, fix it
      </Button>
    </div>
  );
}
