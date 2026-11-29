"use client";

import { useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { askData } from "@/actions/ask";
import { ThinkingShimmer } from "@/app/components/agents/loading-states/thinking-shimmer";
import {
  Message,
  MessageAvatar,
  MessageBubble,
  MessageBubbleContent,
  MessageContent,
  MessageGroup,
  MessageScroller,
} from "@/app/components/agents/message";
import { StreamingResponse } from "@/app/components/agents/streaming-response";
import { Button } from "@/app/components/ui/button";
import { cn } from "@/lib/utils";
import { ASK_BAR_COOKIE } from "./ask-bar-cookie";

/** Shared by the Ask page and the floating Ask bar. */

export type Turn = { role: "user" | "assistant"; content: string; sources?: string[]; error?: boolean };


export function setAskBarVisible(visible: boolean) {
  document.cookie = `${ASK_BAR_COOKIE}=${visible ? "on" : "off"}; path=/; max-age=31536000; samesite=lax`;
}

export function useAskConversation() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loading, setLoading] = useState(false);
  // Bumped by Stop, Clear or a newer question, so a late answer is dropped.
  const run = useRef(0);

  async function send(history: Turn[]) {
    const id = ++run.current;
    setTurns(history);
    setLoading(true);
    const payload = history
      .filter((t) => !t.error)
      .slice(-20)
      .map(({ role, content }) => ({ role, content }));
    let reply: Turn;
    try {
      const res = await askData(payload);
      reply =
        "error" in res
          ? { role: "assistant", content: res.error, error: true }
          : { role: "assistant", content: res.answer, sources: res.sources };
    } catch (err) {
      console.error(err);
      reply = { role: "assistant", content: "Something went wrong. Please try again.", error: true };
    }
    if (id !== run.current) return;
    setTurns([...history, reply]);
    setLoading(false);
  }

  return {
    turns,
    loading,
    ask: (question: string) => {
      if (!loading && question.trim()) void send([...turns, { role: "user", content: question.trim() }]);
    },
    retry: () => void send(turns.slice(0, -1)),
    stop: () => {
      run.current++;
      setLoading(false);
    },
    clear: () => {
      run.current++;
      setLoading(false);
      setTurns([]);
    },
  };
}

const Avatar = () => (
  <MessageAvatar className="bg-midnight-green text-mikado-yellow dark:bg-mikado-yellow dark:text-midnight-green">
    <Sparkles className="h-3.5 w-3.5" />
  </MessageAvatar>
);

export function AskMessages({
  turns,
  loading,
  onRetry,
  className,
}: {
  turns: Turn[];
  loading: boolean;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <MessageScroller className={cn("min-h-0", className)} busy={loading} label="Conversation" contentClassName="p-4">
      <MessageGroup spacing="default">
        {turns.map((t, i) =>
          t.role === "user" ? (
            <Message key={i} from="user" animateIn>
              <MessageContent>
                <MessageBubble variant="solid">
                  <MessageBubbleContent className="whitespace-pre-wrap">{t.content}</MessageBubbleContent>
                </MessageBubble>
              </MessageContent>
            </Message>
          ) : (
            <Message key={i} from="assistant">
              <Avatar />
              <MessageContent>
                <StreamingResponse
                  status={t.error ? "error" : "complete"}
                  copyText={t.content}
                  announce={false}
                  onRetry={t.error && i === turns.length - 1 ? onRetry : undefined}
                  sources={t.sources?.map((s) => ({ id: s, title: s }))}
                  labels={{ source: "Looked at {count} area", sources: "Looked at {count} areas" }}
                >
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">{t.content}</p>
                </StreamingResponse>
              </MessageContent>
            </Message>
          ),
        )}
        {loading && (
          <Message from="assistant">
            <Avatar />
            <MessageContent>
              <ThinkingShimmer className="text-sm">Looking it up…</ThinkingShimmer>
            </MessageContent>
          </Message>
        )}
      </MessageGroup>
    </MessageScroller>
  );
}

export function AskSuggestions({ suggestions, onPick }: { suggestions: string[]; onPick: (q: string) => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {suggestions.map((s) => (
        <Button
          key={s}
          variant="outline"
          size="sm"
          className="h-auto whitespace-normal py-1.5 text-left font-normal"
          onClick={() => onPick(s)}
        >
          {s}
        </Button>
      ))}
    </div>
  );
}
