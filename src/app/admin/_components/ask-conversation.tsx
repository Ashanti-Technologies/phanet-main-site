"use client";

import { useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { ReasoningText } from "@/app/components/agents/loading-states/reasoning-text";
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
import type { AskEvent } from "@/lib/admin-ask";
import { cn } from "@/lib/utils";
import { ASK_BAR_COOKIE } from "./ask-bar-cookie";

/** Shared by the Ask page and the floating Ask bar. */

export type Turn = {
  role: "user" | "assistant";
  content: string;
  sources?: string[];
  error?: boolean;
  /** Answer still arriving. */
  streaming?: boolean;
  /** What the agent is doing right now, e.g. "Looking at members". */
  step?: string;
};

export function setAskBarVisible(visible: boolean) {
  document.cookie = `${ASK_BAR_COOKIE}=${visible ? "on" : "off"}; path=/; max-age=31536000; samesite=lax`;
}

/** The web shows plain text: drop markdown the model slips in. */
const plain = (s: string) =>
  s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/^#{1,6}\s+/gm, "");

const GENERIC_ERROR = "Something went wrong. Please try again.";

export function useAskConversation() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loading, setLoading] = useState(false);
  // Bumped by Stop, Clear or a newer question, so late events are dropped.
  const run = useRef(0);
  const abort = useRef<AbortController | null>(null);

  async function send(history: Turn[]) {
    abort.current?.abort();
    const id = ++run.current;
    const controller = new AbortController();
    abort.current = controller;
    const live = () => id === run.current;
    // The streaming answer is always the last turn.
    const patch = (fn: (t: Turn) => Turn) => {
      if (live()) setTurns((prev) => [...prev.slice(0, -1), fn(prev[prev.length - 1])]);
    };
    const apply = (ev: AskEvent) => {
      if (ev.type === "step") patch((t) => ({ ...t, step: ev.label }));
      else if (ev.type === "text") patch((t) => ({ ...t, content: t.content + ev.text }));
      else if (ev.type === "reset") patch((t) => ({ ...t, content: "" }));
      else if (ev.type === "done") patch((t) => ({ ...t, streaming: false, sources: ev.sources }));
      else patch((t) => ({ ...t, streaming: false, error: true, content: ev.message }));
    };

    setTurns([...history, { role: "assistant", content: "", streaming: true, step: "Reading your question" }]);
    setLoading(true);
    let message = GENERIC_ERROR;
    try {
      const res = await fetch("/admin/ask/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          history
            .filter((t) => !t.error)
            .slice(-20)
            .map(({ role, content }) => ({ role, content })),
        ),
        signal: controller.signal,
      });
      if (res.redirected) {
        message = "Your admin session has ended. Please sign in again.";
        throw new Error(message);
      }
      if (!res.ok || !res.body) {
        message = ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? GENERIC_ERROR;
        throw new Error(message);
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) if (line.trim()) apply(JSON.parse(line) as AskEvent);
      }
      patch((t) => (t.streaming ? { ...t, streaming: false, error: !t.content, content: t.content || GENERIC_ERROR } : t));
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error(err);
      patch(() => ({ role: "assistant", content: message, error: true }));
    } finally {
      if (live()) setLoading(false);
    }
  }

  const halt = () => {
    abort.current?.abort();
    run.current++;
    setLoading(false);
  };

  return {
    turns,
    loading,
    ask: (question: string) => {
      if (!loading && question.trim()) void send([...turns, { role: "user", content: question.trim() }]);
    },
    retry: () => void send(turns.slice(0, -1)),
    stop: () => {
      halt();
      // Keep what already arrived; drop an answer that never started.
      setTurns((prev) => {
        const last = prev[prev.length - 1];
        if (!last?.streaming) return prev;
        return last.content ? [...prev.slice(0, -1), { ...last, streaming: false }] : prev.slice(0, -1);
      });
    },
    clear: () => {
      halt();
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
    <MessageScroller className={cn("min-h-0", className)} busy={loading} followOutput label="Conversation" contentClassName="p-4">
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
                {t.streaming && !t.content ? (
                  <ReasoningText phrases={[t.step ?? "Thinking"]} className="py-1 text-sm" />
                ) : (
                  <StreamingResponse
                    status={t.error ? "error" : t.streaming ? "streaming" : "complete"}
                    copyText={plain(t.content)}
                    announce={false}
                    onRetry={t.error && i === turns.length - 1 ? onRetry : undefined}
                    sources={t.sources?.map((s) => ({ id: s, title: s }))}
                    labels={{ source: "Looked at {count} area", sources: "Looked at {count} areas" }}
                  >
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{plain(t.content)}</p>
                  </StreamingResponse>
                )}
              </MessageContent>
            </Message>
          ),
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
