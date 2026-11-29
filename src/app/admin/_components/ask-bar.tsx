"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown, EyeOff, Maximize2, RotateCcw, Sparkles } from "lucide-react";
import { PromptInput } from "@/app/components/agents/prompt-input";
import { SPRING_MORPH } from "@/lib/ease";
import { AskMessages, AskSuggestions, setAskBarVisible, useAskConversation } from "./ask-conversation";

const COLLAPSED = 360;
const EXPANDED = 672;

/**
 * Floating Ask composer on every admin page: a compact bar that grows into a
 * conversation panel when focused. The conversation survives page changes
 * (the admin layout stays mounted). Hidden per browser from the user menu.
 */
export function AskBar({ suggestions }: { suggestions: string[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const reduce = useReducedMotion() ?? false;
  const { turns, loading, ask, retry, stop, clear } = useAskConversation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const expanded = open || loading;

  // Opening (click, ⌘J) mounts the composer; put the cursor in it.
  useEffect(() => {
    if (open) requestAnimationFrame(() => ref.current?.querySelector("textarea")?.focus());
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === "Escape" && ref.current?.contains(document.activeElement)) {
        setOpen(false);
        (document.activeElement as HTMLElement | null)?.blur();
      }
    };
    const onPointer = (e: PointerEvent) => {
      // Ignore clicks inside the bar or in portalled menus/tooltips it opened.
      const target = e.target as Element;
      if (!ref.current?.contains(target) && !target.closest("[data-radix-popper-content-wrapper],[role=menu],[role=listbox]")) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);

  // The Ask page has the full-size version.
  if (pathname.startsWith("/admin/ask")) return null;

  const hide = () => {
    setAskBarVisible(false);
    router.refresh();
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 lg:left-60">
      <motion.div
        ref={ref}
        role="region"
        aria-label="Ask a data question"
        initial={false}
        animate={{ width: expanded ? EXPANDED : COLLAPSED, borderRadius: expanded ? 16 : 999 }}
        transition={reduce ? { duration: 0 } : SPRING_MORPH}
        style={{ maxWidth: "100%" }}
        className="pointer-events-auto overflow-hidden border border-border bg-card/95 shadow-2xl shadow-black/10 backdrop-blur supports-[backdrop-filter]:bg-card/80"
      >
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              key="panel"
              initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
              animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={reduce ? { duration: 0.12 } : SPRING_MORPH}
              className="border-b border-border"
            >
              <div className="flex items-center gap-1 border-b border-border px-3 py-2">
                <Sparkles className="h-4 w-4 text-mikado-yellow" />
                <span className="text-sm font-medium">Ask</span>
                <span className="ml-1 text-xs text-muted-foreground">Read-only</span>
                <div className="ml-auto flex items-center">
                  {turns.length > 0 && (
                    <IconButton label="New conversation" onClick={clear}>
                      <RotateCcw className="h-3.5 w-3.5" />
                    </IconButton>
                  )}
                  <Link
                    href="/admin/ask"
                    aria-label="Open Ask page"
                    title="Open Ask page"
                    className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </Link>
                  <IconButton label="Hide the Ask bar (turn it back on from your user menu)" onClick={hide}>
                    <EyeOff className="h-3.5 w-3.5" />
                  </IconButton>
                  <IconButton label="Minimise" onClick={() => setOpen(false)}>
                    <ChevronDown className="h-4 w-4" />
                  </IconButton>
                </div>
              </div>
              {turns.length ? (
                <AskMessages turns={turns} loading={loading} onRetry={retry} className="max-h-[55dvh]" />
              ) : (
                <div className="max-h-[40dvh] overflow-y-auto p-4">
                  <AskSuggestions suggestions={suggestions} onPick={ask} />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {expanded ? (
          <PromptInput
            onSubmit={ask}
            loading={loading}
            onStop={stop}
            minRows={1}
            maxRows={6}
            className="rounded-none border-0 bg-transparent"
            labels={{ placeholder: "Ask about registrations, members, attendance…", label: "Question", send: "Ask" }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex h-11 w-full items-center gap-2 px-4 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-mikado-yellow" />
            <span className="flex-1 truncate text-left">Ask anything…</span>
            <kbd className="rounded border border-border px-1.5 font-mono text-[10px]">⌘J</kbd>
          </button>
        )}
      </motion.div>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-7 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}
