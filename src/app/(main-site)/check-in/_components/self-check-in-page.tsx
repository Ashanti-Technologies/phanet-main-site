import { getServerAuthSession } from "@/lib/auth";
import { arrivalId, eventByCode, findPeople } from "@/lib/check-in";
import { arrivalOpen, clock, dayLabel, nextSession, selfOpenSessions } from "@/lib/check-in-window";
import { CheckAgainButton, SelfCheckIn } from "./self-check-in";

/** Behind the posters: the gate link records arrival, the hall link records the session on now. */
export async function SelfCheckInPage({ code, place }: { code: string; place: "arrive" | "hall" }) {
  const event = await eventByCode(code);
  return (
    <main className="bg-background pt-24 pb-16 text-foreground sm:pt-32">
      <div className="mx-auto w-full max-w-md px-4">
        {!event ? (
          <Message title="This link isn't active">Please see the check-in desk.</Message>
        ) : (
          <Open event={event} code={code} place={place} />
        )}
      </div>
    </main>
  );
}

async function Open({
  event,
  code,
  place,
}: {
  event: NonNullable<Awaited<ReturnType<typeof eventByCode>>>;
  code: string;
  place: "arrive" | "hall";
}) {
  const now = new Date();
  const sessions =
    place === "arrive"
      ? arrivalOpen(event, now)
        ? [{ id: arrivalId(event.id), title: "Arrival" }]
        : []
      : selfOpenSessions(event.sessions, now).map((s) => ({ id: s.id, title: s.title }));

  if (!sessions.length) {
    const next = place === "hall" ? nextSession(event.sessions, now) : null;
    const text = next
      ? `Check-in here for ${next.title} opens when it starts: ${dayLabel(next.date)} at ${clock(next.date)}. If you're here early, please see the check-in desk.`
      : place === "arrive" && now < event.date
        ? `Check-in opens on ${dayLabel(event.date)}. If you're here early, please see the check-in desk.`
        : "There's nothing to check in to right now.";
    return (
      <Message title="Check-in isn't open yet" event={event.title}>
        {text}
        <CheckAgainButton />
      </Message>
    );
  }

  const session = await getServerAuthSession();
  const mine = session ? await findPeople(event.id, { userId: session.user.id }) : [];
  return (
    <SelfCheckIn
      code={code}
      place={place}
      event={{ title: event.title, date: event.date, endDate: event.endDate }}
      now={now.toISOString()}
      sessions={sessions}
      mine={mine}
    />
  );
}

function Message({ title, event, children }: { title: string; event?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3 rounded-2xl border bg-card p-6 text-center">
      {event && <p className="text-xs font-semibold uppercase tracking-widest text-primary">{event}</p>}
      <h1 className="font-serif text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="space-y-4 text-muted-foreground">{children}</div>
    </div>
  );
}
