"use client";

import { Sparkles } from "lucide-react";
import { PromptInput } from "@/app/components/agents/prompt-input";
import { AskMessages, AskSuggestions, useAskConversation } from "@/app/admin/_components/ask-conversation";

export function AskChat({ suggestions }: { suggestions: string[] }) {
  const { turns, loading, ask, retry, stop } = useAskConversation();

  return (
    <div className="flex h-[calc(100dvh-16rem)] min-h-[26rem] flex-col overflow-hidden rounded-xl border border-border bg-card">
      {turns.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 overflow-y-auto p-6 text-center">
          <Sparkles className="h-6 w-6 text-mikado-yellow" />
          <p className="max-w-md text-sm text-muted-foreground">
            Ask in plain words, including breakdowns, cross-tabs and &ldquo;who…&rdquo; lists. Answers come from
            PHANET&apos;s records, limited to what your access covers. Nothing gets changed.
          </p>
          <div className="max-w-2xl">
            <AskSuggestions suggestions={suggestions} onPick={ask} />
          </div>
        </div>
      ) : (
        <AskMessages turns={turns} loading={loading} onRetry={retry} className="flex-1" />
      )}
      <div className="border-t border-border p-3">
        <PromptInput
          onSubmit={ask}
          loading={loading}
          onStop={stop}
          minRows={1}
          maxRows={6}
          labels={{ placeholder: "Ask about registrations, members, attendance…", label: "Question", send: "Ask" }}
        />
      </div>
    </div>
  );
}
