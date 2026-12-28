"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Textarea } from "@/app/components/ui/textarea";
import { Switch } from "@/app/components/ui/switch";
import { Card, CardContent } from "@/app/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { previewEmail, resolveSegment, sendBatch } from "@/actions/messages";
import { MEMBER_VARIABLES, memberVars, smsSegments } from "@/lib/messaging/compose";
import { renderTemplate } from "@/lib/messaging/utils";
import type { SegmentInput } from "@/lib/schemas/message.schema";
import { ConfirmAction } from "@/app/admin/_components/confirm-action";
import { EmptyBox, Field, OptionSelect } from "@/app/admin/_components/form-bits";
import { AGE_LABEL, STATUS_LABEL } from "@/app/admin/members/_components/members-table";
import { CHANNEL_LABEL, MessagePreview, VariableChips, insertAtCaret } from "../../_components/message-preview";

type Channel = "EMAIL" | "SMS";
type Status = NonNullable<SegmentInput["status"]>;
type AgeBucket = NonNullable<SegmentInput["ageBucket"]>;

type Template = { id: string; name: string; channel: Channel; subject: string | null; body: string };
type Audience = { key: string; count: number; sample: { id: string; fullName: string; preferredName: string | null; unitName: string }[] };

// Statuses someone can be messaged on purpose. Transferred and deceased never are.
const STATUSES: Status[] = ["VISITOR", "PENDING_APPROVAL", "REGULAR", "MEMBER", "INACTIVE"];
const AGES: AgeBucket[] = ["under18", "18-29", "30-49", "50-69", "70plus"];
/** The audience with no filter chosen (see segmentWhere). */
const EVERYONE = "Everyone except inactive, transferred and deceased members";
/** Fills the preview until a real recipient is known. */
const EXAMPLE = { fullName: "Ama Mensah", preferredName: null, unitName: "Accra" };

export function ComposeForm({
  templates,
  units,
  tags,
  canSeeSent,
}: {
  templates: Template[];
  units: { id: string; name: string }[];
  tags: { id: string; label: string }[];
  /** May open the Sent page, where a send's results are shown. */
  canSeeSent: boolean;
}) {
  const router = useRouter();
  const [channel, setChannel] = useState<Channel>("EMAIL");
  const [name, setName] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const [unitId, setUnitId] = useState("");
  const [tagId, setTagId] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [ageBucket, setAgeBucket] = useState<AgeBucket | "">("");
  const [respectPreferences, setRespectPreferences] = useState(true);

  const [audience, setAudience] = useState<Audience | null>(null);
  const [audienceError, setAudienceError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState<{ key: string; subject: string; html: string } | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const segment = useMemo<SegmentInput>(
    () => ({
      q: null,
      unitId: unitId || null,
      tagId: tagId || null,
      status: status || null,
      ageBucket: ageBucket || null,
      respectPreferences,
    }),
    [unitId, tagId, status, ageBucket, respectPreferences],
  );

  // The count follows the filters; a stale answer is dropped.
  const audienceKey = JSON.stringify([segment, channel]);
  const counting = audience?.key !== audienceKey && !audienceError;
  useEffect(() => {
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const res = await resolveSegment(segment, channel);
        if (stale) return;
        setAudienceError(null);
        setAudience({ key: audienceKey, ...res });
      } catch {
        if (!stale) setAudienceError("Couldn't count the recipients.");
      }
    }, 350);
    return () => {
      stale = true;
      clearTimeout(t);
    };
    // audienceKey stands for segment + channel; `attempt` re-runs it after a failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audienceKey, attempt]);

  const current = audience?.key === audienceKey ? audience : null;
  const count = current?.count ?? null;
  const example = current?.sample[0] ?? EXAMPLE;
  const vars = useMemo(
    () => memberVars(example),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [example.fullName, example.preferredName, example.unitName],
  );

  // Emails are previewed exactly as sent, so the server renders them.
  const emailKey = channel === "EMAIL" && body.trim() ? JSON.stringify([subject, body, vars]) : "";
  useEffect(() => {
    if (!emailKey) return;
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const res = await previewEmail({ subject, body, vars });
        if (stale) return;
        setPreviewFailed(false);
        setEmail({ key: emailKey, ...res });
      } catch {
        // Keep the last preview, and say so if there is none to keep.
        if (!stale) setPreviewFailed(true);
      }
    }, 500);
    return () => {
      stale = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailKey]);

  const channelTemplates = templates.filter((t) => t.channel === channel);
  const sms = smsSegments(body);
  const people = (n: number) => `${n.toLocaleString("en-GB")} ${n === 1 ? "member" : "members"}`;

  function applyTemplate(id: string) {
    setTemplateId(id);
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    setSubject(tpl.subject ?? "");
    setBody(tpl.body);
  }

  const filters = [
    unitId && `Unit: ${units.find((u) => u.id === unitId)?.name}`,
    tagId && `Tag: ${tags.find((t) => t.id === tagId)?.label}`,
    status && `Status: ${STATUS_LABEL[status]}`,
    ageBucket && `Age: ${AGE_LABEL[ageBucket]}`,
  ].filter(Boolean);
  const audienceSummary = filters.length ? filters.join(", ") : EVERYONE;

  const missing = !body.trim()
    ? "Write the message first."
    : channel === "EMAIL" && !subject.trim()
      ? "Add a subject."
      : count === 0
        ? "Nobody matches this audience."
        : null;
  const canSend = !missing && !counting && !!count && !sent;

  async function send() {
    const res = await sendBatch({
      name: (name.trim() || (channel === "EMAIL" ? subject.trim() : body.trim().slice(0, 60))).slice(0, 160),
      channel,
      templateId: templateId || null,
      subject: channel === "EMAIL" ? subject : null,
      body,
      segment,
    });
    if (res.success) {
      setSent(true); // the button stays off while the next page loads, so it can't go out twice
      if (canSeeSent) router.push(`/admin/messages/batches/${res.id}`);
    }
    return res;
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <Card>
        <CardContent className="space-y-8">
          <section className="space-y-4" aria-labelledby="compose-audience">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="compose-audience" className="text-base font-semibold tracking-tight">
                Audience
              </h2>
              <Tabs
                value={channel}
                onValueChange={(v) => {
                  setChannel(v as Channel);
                  setTemplateId("");
                }}
              >
                <TabsList aria-label="Channel">
                  <TabsTrigger value="EMAIL" className="px-4">
                    Email
                  </TabsTrigger>
                  <TabsTrigger value="SMS" className="px-4">
                    SMS
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Unit">
                <OptionSelect
                  value={unitId}
                  onChange={setUnitId}
                  options={units.map((u) => ({ value: u.id, label: u.name }))}
                  placeholder="All units"
                  none="All units"
                />
              </Field>
              <Field label="Tag">
                <OptionSelect
                  value={tagId}
                  onChange={setTagId}
                  options={tags.map((t) => ({ value: t.id, label: t.label }))}
                  placeholder="All tags"
                  none="All tags"
                />
              </Field>
              <Field label="Status">
                <OptionSelect
                  value={status}
                  onChange={(v) => setStatus(v as Status | "")}
                  options={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
                  placeholder="Any, except inactive"
                  none="Any, except inactive"
                />
              </Field>
              <Field label="Age">
                <OptionSelect
                  value={ageBucket}
                  onChange={(v) => setAgeBucket(v as AgeBucket | "")}
                  options={AGES.map((a) => ({ value: a, label: AGE_LABEL[a] }))}
                  placeholder="All ages"
                  none="All ages"
                />
              </Field>
            </div>

            <label className="flex items-center gap-3 text-sm">
              <Switch checked={respectPreferences} onCheckedChange={setRespectPreferences} />
              Leave out people who opted out of {channel === "EMAIL" ? "emails" : "texts"}
            </label>

            <div className="rounded-md border bg-muted/30 px-4 py-3" aria-live="polite">
              {audienceError ? (
                <p role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
                  {audienceError}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAudienceError(null);
                      setAttempt((a) => a + 1);
                    }}
                  >
                    Try again
                  </Button>
                </p>
              ) : (
                <>
                  <p className="flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-semibold tabular-nums tracking-tight">
                      {count === null ? "…" : count.toLocaleString("en-GB")}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {count === 1 ? "member has" : "members have"} {channel === "EMAIL" ? "an email address" : "a phone number"} and
                      match
                    </span>
                    {counting && <Loader2 className="h-3.5 w-3.5 animate-spin self-center text-muted-foreground" aria-label="Counting" />}
                  </p>
                  {current && current.count > 0 && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {current.sample.map((m) => m.preferredName || m.fullName).join(", ")}
                      {current.count > current.sample.length && ` and ${(current.count - current.sample.length).toLocaleString("en-GB")} more`}
                    </p>
                  )}
                </>
              )}
              <p className="mt-1.5 text-xs text-muted-foreground">
                Inactive members are left out unless you pick that status. Transferred and deceased members can&apos;t be picked here.
              </p>
            </div>
          </section>

          <section className="space-y-4 border-t pt-6" aria-labelledby="compose-message">
            <h2 id="compose-message" className="text-base font-semibold tracking-tight">
              Message
            </h2>

            {channelTemplates.length > 0 && (
              <Field label="Start from a template" className="max-w-sm">
                <OptionSelect
                  value={templateId}
                  onChange={applyTemplate}
                  options={channelTemplates.map((t) => ({ value: t.id, label: t.name }))}
                  placeholder="Write from scratch"
                  none="Write from scratch"
                />
              </Field>
            )}

            {channel === "EMAIL" && (
              <Field label="Subject" required>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
              </Field>
            )}

            <div className="space-y-2">
              <Field label="Message" required>
                <Textarea
                  ref={bodyRef}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className={channel === "EMAIL" ? "min-h-72" : "min-h-36"}
                  maxLength={10_000}
                />
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <VariableChips
                  variables={MEMBER_VARIABLES}
                  onInsert={(token) => insertAtCaret(bodyRef.current, body, token, setBody)}
                />
                {channel === "SMS" && (
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    {sms.length} characters, {sms.segments} {sms.segments === 1 ? "text" : "texts"} each
                  </span>
                )}
              </div>
              {channel === "EMAIL" && (
                <p className="text-xs text-muted-foreground">
                  Sent with the PHANET header and footer. Blank lines start a new paragraph.
                </p>
              )}
            </div>

            <Field label="Name in Sent" hint="Only admins see this. Left blank, the subject or opening words are used." className="max-w-sm">
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={160} placeholder="Easter Sunday reminder" />
            </Field>
          </section>
        </CardContent>
      </Card>

      <Card className="lg:sticky lg:top-20">
        <CardContent className="space-y-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Preview</h2>
            <p className="text-xs text-muted-foreground">
              As {example.preferredName || example.fullName} {current?.sample.length ? "will get it" : "(an example) would get it"}.
            </p>
          </div>

          {channel === "EMAIL" ? (
            body.trim() && email ? (
              <MessagePreview channel="EMAIL" subject={email.subject} html={email.html} />
            ) : (
              <EmptyBox>
                {!body.trim()
                  ? "Write the email to see it here."
                  : previewFailed
                    ? "The preview didn't load. The email can still be sent."
                    : "Building the preview…"}
              </EmptyBox>
            )
          ) : (
            <MessagePreview channel="SMS" text={renderTemplate(body, vars)} />
          )}

          <dl className="space-y-1.5 border-t pt-4 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">To</dt>
              <dd className="text-right">{count === null ? "Counting…" : people(count)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Audience</dt>
              <dd className="text-right">{audienceSummary}</dd>
            </div>
            {channel === "SMS" && !!count && sms.segments > 0 && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Texts billed</dt>
                <dd className="font-mono tabular-nums">about {(sms.segments * count).toLocaleString("en-GB")}</dd>
              </div>
            )}
          </dl>

          <ConfirmAction
            trigger={
              <Button className="w-full" disabled={!canSend} aria-describedby="send-status">
                <Send className="mr-1.5 h-4 w-4" />
                {count ? `Send to ${people(count)}` : "Send"}
              </Button>
            }
            title={`Send this ${CHANNEL_LABEL[channel].toLowerCase()} to ${people(count ?? 0)}?`}
            description={
              <>
                <p>
                  {audienceSummary}
                  {!respectPreferences && ", including people who opted out"}.
                </p>
                {channel === "SMS" && (
                  <p>
                    About {(sms.segments * (count ?? 0)).toLocaleString("en-GB")} texts will be billed ({sms.segments} per person; names can
                    change the length).
                  </p>
                )}
                <p>It goes out straight away and can&apos;t be recalled.</p>
              </>
            }
            confirmLabel="Send now"
            onConfirm={send}
          />
          <p id="send-status" role="status" className="text-center text-xs text-muted-foreground">
            {sent ? (canSeeSent ? "Sent. Opening the results…" : "Sent.") : missing}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
