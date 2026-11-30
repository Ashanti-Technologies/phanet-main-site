import { askAdminStream, type AskEvent } from "@/lib/admin-ask";
import { getAbilityContext, requirePermission } from "@/lib/auth-guard";
import { track } from "@/lib/posthog-server";
import { askHistorySchema } from "@/lib/schemas/ask.schema";

/**
 * Ask on the web, streamed as NDJSON (one AskEvent per line). Read-only;
 * tools follow the admin's own access (or the previewed user's). A route,
 * not a server action, because the answer streams.
 */
export async function POST(req: Request) {
  // Redirects to sign-in (fetch sees `redirected`) when the admin session has lapsed.
  await requirePermission("access", "AdminPanel");
  const parsed = askHistorySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Please type a question." }, { status: 400 });
  const ctx = await getAbilityContext();

  const encoder = new TextEncoder();
  const events = askAdminStream(ctx, parsed.data, "web");
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await events.next();
      if (done) return controller.close();
      controller.enqueue(encoder.encode(`${JSON.stringify(value satisfies AskEvent)}\n`));
      if (value.type === "done") track("admin_ask", ctx.userId, { channel: "web", sources: value.sources });
    },
    // Stop button / closed tab: stop the model too.
    async cancel() {
      await events.return(undefined);
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform" },
  });
}
