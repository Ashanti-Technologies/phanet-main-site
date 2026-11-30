import Groq from "groq-sdk";
import type { ChatCompletionMessageParam } from "groq-sdk/resources/chat/completions";
import { prisma } from "@/lib/database";
import { ELIM_SYSTEM_PROMPT } from "@/lib/elim";
import { log } from "@/lib/logger";
import { sendWhatsAppText, showTyping, toWhatsAppFormatting } from "@/lib/messaging/providers/whatsapp";
import { setWhatsAppConsent } from "@/lib/whatsapp-consent";
import { ELIM_TOOLS, runElimTool, type ToolContext } from "@/lib/whatsapp-tools";
import {
  ADMIN_ANSWER_PLACEHOLDER,
  DONE_PATTERN,
  LINK_PATTERN,
  askFromWhatsApp,
  endAskSession,
  isAskMessage,
  linkFromWhatsApp,
} from "@/lib/whatsapp-admin";

/** Elim on WhatsApp: appended to the shared prompt, never replacing its boundaries. */
const WHATSAPP_PROMPT = `${ELIM_SYSTEM_PROMPT}

## WHATSAPP
You are chatting on WhatsApp, so:
- Use WhatsApp formatting only: *bold*, _italic_ and "-" lists. No headings, tables or [text](link) links. Write links out in full.
- Keep replies short: a few short paragraphs at most.
- Prayer requests: after praying with them, ask whether they'd like their request passed to the PHANET prayer team. Only if they say yes, call save_prayer_request. Never say it was passed on unless the tool succeeded.
- For events, dates, registration, giving or finding a chapter, call the matching tool and use only what it returns. Share the links it gives exactly. If someone wants to join a chapter, ask which town they're in, then call find_chapter.`;


/** The parts of a webhook `messages[]` item we read. */
export type InboundMessage = {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
  button?: { text: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
};

export function inboundText(m: InboundMessage): string | null {
  const text =
    m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title;
  return text?.trim() || null;
}

/** Opt-out keywords are matched exactly, so "stop worrying" still reaches Elim. */
export function optKeyword(text: string): "STOP" | "START" | null {
  const word = text.trim().toUpperCase().replace(/[.!]+$/, "");
  if (["STOP", "UNSUBSCRIBE"].includes(word)) return "STOP";
  if (["START", "SUBSCRIBE"].includes(word)) return "START";
  return null;
}

const HISTORY = 20;
const MAX_TOOL_ROUNDS = 3;

/**
 * Handle one incoming WhatsApp message. Runs after the webhook has answered
 * Meta, so it must never throw.
 * ponytail: messages sent in quick succession each get their own reply; queue per
 * contact if that reads badly.
 */
export async function handleInbound(m: InboundMessage, profileName?: string) {
  try {
    const waId = m.from;
    const text = inboundText(m);
    const contact = await prisma.whatsAppContact.upsert({
      where: { waId },
      create: { waId, name: profileName },
      update: profileName ? { name: profileName } : {},
    });
    // Meta retries webhooks; the unique wamid makes a repeat a no-op.
    const { count } = await prisma.whatsAppMessage.createMany({
      data: [{ waId, sender: "CONTACT", body: text ?? `[${m.type}]`, wamid: m.id }],
      skipDuplicates: true,
    });
    if (count === 0) return;
    await showTyping(m.id);

    let reply: string;
    let stored: string | undefined;
    const keyword = text && optKeyword(text);
    if (keyword === "STOP") {
      await setWhatsAppConsent(`+${waId}`, false);
      reply = "You won't get updates from PHANET on WhatsApp any more. Reply START to turn them back on. You can still message us any time.";
    } else if (keyword === "START") {
      await setWhatsAppConsent(`+${waId}`, true);
      reply = "Welcome back! You'll get PHANET updates on WhatsApp again. Reply STOP any time to turn them off.";
    } else if (text && LINK_PATTERN.test(text)) {
      reply = await linkFromWhatsApp(waId, text);
    } else if (text && DONE_PATTERN.test(text)) {
      await endAskSession(waId);
      reply = "Done. You're back with Elim. Send /ask any time to look up PHANET data again.";
    } else if (text && (await isAskMessage(contact, text))) {
      reply = await askFromWhatsApp(contact, text);
      stored = ADMIN_ANSWER_PLACEHOLDER;
    } else if (!text) {
      reply = "Sorry, I can only read text messages for now. Please type your message and I'll gladly help. 🙏";
    } else {
      reply = await elimReply(waId, contact.name);
    }
    await sendAndStore(waId, reply, stored);
  } catch (err) {
    log.error("whatsapp", "inbound handling failed", { wamid: m.id, err });
  }
}

async function elimReply(waId: string, name: string | null): Promise<string> {
  const history = await prisma.whatsAppMessage.findMany({
    where: { waId },
    orderBy: { createdAt: "desc" },
    take: HISTORY,
    select: { sender: true, body: true },
  });
  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: WHATSAPP_PROMPT },
    ...history.reverse().map((h) => ({
      role: h.sender === "CONTACT" ? ("user" as const) : ("assistant" as const),
      content: h.body,
    })),
  ];

  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const res = await groq.chat.completions.create({
      model: "openai/gpt-oss-120b",
      max_tokens: 800,
      temperature: 0.7,
      messages,
      // Last round: no tools, so the model has to answer in words.
      ...(round < MAX_TOOL_ROUNDS && { tools: ELIM_TOOLS }),
    });
    const msg = res.choices[0]?.message;
    if (!msg?.tool_calls?.length) {
      return toWhatsAppFormatting(msg?.content ?? "") || "Sorry, I couldn't put a reply together just now. Please try again in a moment.";
    }
    messages.push({ role: "assistant", content: msg.content ?? "", tool_calls: msg.tool_calls });
    for (const call of msg.tool_calls) {
      messages.push({ role: "tool", tool_call_id: call.id, content: await runTool(call.function.name, call.function.arguments, { waId, name }) });
    }
  }
  return "Sorry, I couldn't put a reply together just now. Please try again in a moment.";
}

async function runTool(tool: string, rawArgs: string, ctx: ToolContext): Promise<string> {
  try {
    const args = JSON.parse(rawArgs || "{}") as Record<string, unknown>;
    return JSON.stringify(await runElimTool(tool, args, ctx));
  } catch (err) {
    log.error("whatsapp", "tool failed", { tool, err });
    return JSON.stringify({ ok: false, error: "That lookup failed. Point them to https://www.phanerosisnetwork.com instead." });
  }
}

/** Sends `body`; logs `stored` in its place when given (admin answers). */
async function sendAndStore(waId: string, body: string, stored = body) {
  const res = await sendWhatsAppText(waId, body);
  if (!res.ok) {
    log.error("whatsapp", "reply failed", { waId, err: res.error });
    return;
  }
  await prisma.whatsAppMessage.create({
    data: { waId, sender: "BOT", body: stored, wamid: res.providerRef },
  });
}
