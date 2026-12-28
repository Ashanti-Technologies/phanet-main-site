"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Wallet, X } from "lucide-react";
import { setExpenseStatus } from "@/actions/finance";
import type { ExpenseStatusKey } from "@/lib/schemas/finance.schema";
import { Button } from "@/app/components/ui/button";
import { ConfirmAction } from "@/app/admin/_components/confirm-action";
import { errorText } from "@/app/admin/_components/form-bits";

type Step = {
  to: ExpenseStatusKey;
  label: string;
  icon: typeof Check;
  variant: "default" | "outline";
  /** Set for steps that can't be reversed: asked before it happens. */
  confirm?: { title: string; body: string };
};

const PAID = {
  title: "Mark this expense as paid?",
  body: "It counts as spent from now on, against its budget too. To undo it later you would have to void the expense.",
};
const REJECTED = {
  title: "Reject this expense?",
  body: "It is closed without being paid and can't be reopened. A new request would have to be recorded.",
};

// Mirrors ALLOWED_TRANSITIONS in src/actions/finance.ts (the server re-checks).
const NEXT: Record<ExpenseStatusKey, Step[]> = {
  PENDING: [
    { to: "PAID", label: "Approve and mark paid", icon: Wallet, variant: "default", confirm: PAID },
    { to: "APPROVED", label: "Approve", icon: Check, variant: "outline" },
    { to: "REJECTED", label: "Reject", icon: X, variant: "outline", confirm: REJECTED },
  ],
  APPROVED: [
    { to: "PAID", label: "Mark paid", icon: Wallet, variant: "default", confirm: PAID },
    { to: "REJECTED", label: "Reject", icon: X, variant: "outline", confirm: REJECTED },
  ],
  PAID: [],
  REJECTED: [],
};

export function ExpenseActions({ id, status }: { id: string; status: ExpenseStatusKey }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function go(to: ExpenseStatusKey) {
    const res = await setExpenseStatus({ id, status: to });
    router.refresh();
    return res;
  }

  return (
    <>
      {NEXT[status].map(({ to, label, icon: Icon, variant, confirm }) => {
        const button = (
          <Button
            key={to}
            size="sm"
            variant={variant}
            disabled={pending}
            onClick={
              confirm
                ? undefined
                : () => {
                    setError(null);
                    startTransition(async () => {
                      try {
                        await go(to);
                      } catch (err) {
                        setError(errorText(err, "That didn't save. Try again."));
                      }
                    });
                  }
            }
          >
            {pending && !confirm ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Icon className="mr-1.5 h-4 w-4" />}
            {label}
          </Button>
        );
        return confirm ? (
          <ConfirmAction
            key={to}
            trigger={button}
            title={confirm.title}
            description={<p>{confirm.body}</p>}
            confirmLabel={label}
            destructive={to === "REJECTED"}
            onConfirm={() => go(to)}
          />
        ) : (
          button
        );
      })}
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
