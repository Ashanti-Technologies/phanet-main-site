# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Marketing + fundraising site for **Phanerosis Prayer Network International (PHANET)**.

Package manager is **pnpm** (there is a `pnpm-workspace.yaml` and `pnpm-lock.yaml` — do not switch to npm/yarn). No test runner is configured.

The Prisma client is generated into `src/app/generated/prisma` (note: inside `src/app`, not `node_modules`). Import it from `@/app/generated/prisma/client` — never edit files under that directory by hand.

## Environment

Required env vars (see `.env`): `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `GROQ_API_KEY`, `YOUTUBE_API_KEY`, `PAYSTACK_SECRET_KEY` (online giving; the Paystack webhook URL is `/api/payments/paystack/webhook`). Optional: `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (WhatsApp; webhook at `/api/messaging/whatsapp/webhook`), `EVENT_SMS_SENDER_ID` (sender name on event registration texts; max 11 characters and approved by the SMS provider, else the provider default), `LOG_LEVEL` (debug|info|warn|error; default debug in dev, info in prod), `LOG_PRISMA_QUERIES=1` (log every Prisma query at debug).

## Architecture

### Subdomain proxy

`src/proxy.ts` is a Next.js 16 **proxy** (the renamed middleware). It rewrites a few `hoe.` paths to the Heaven on Earth event, and 308-redirects the retired `projects.` host to `/projects` on the main domain. Projects are ordinary main-site pages (`src/app/(main-site)/projects`).

### Logging

Server code logs through `log` from `src/lib/logger.ts` — `log.error("payments", "initialize failed", { reference, err })` — never `console.*`. Prod writes one JSON line per call (Vercel log search); `log.error` also reports to PostHog error tracking. Unhandled server errors are caught by `onRequestError` in `src/instrumentation.ts`. Client components keep `console.error` (PostHog autocaptures client exceptions). Self-check: `pnpm tsx scripts/logger-check.ts`.

### Serialization

Decimal/Date values from Prisma do not serialize cleanly to client components — use `src/lib/serializers/serializePrisma.ts` when passing fundraising models (Project, Commitment, PaymentIntent) from server to client.

### Server actions

Mutations triggered from React components go in `src/actions/` (Zod v4 schemas in `src/lib/schemas/`). Prefer extending these over adding new API routes.

### Access control

Admin access = `AdminRoleAssignment` rows (user → `AdminRole`, everywhere or limited to one church unit, optional expiry). A role is a list of permission keys from `src/lib/rbac/catalog.ts`; the catalog maps each key to CASL rules, so new capabilities are code changes and roles only combine them. `User.role` is **not** an authorization source, and Better Auth's admin-plugin endpoints are disabled on purpose (`admin({ roles: { user: userAc } })`). Never grant admin access from unit membership (members choose units themselves on public forms).

- Every server action / admin page / route checks a specific permission: `requirePermission(action, Subject, instance?)`. `requireAdmin()` alone only proves "some admin". `requirePermission` also enforces the admin session rules (2FA, 12h) whenever the check needs admin powers.
- Type-level checks (no instance) ignore self-only rules, but **pass for unit-limited users**: narrow lists with `scopeOf(action, subject)` and pass `{ unitIds }` (member's units) as the instance for mutations. Use `requireOrgWide` where unit-limited access must not count (exports, households, birthdays).
- Managing roles is Super Admin only (`requireSuperAdmin`). Granting/removing access: Super Admins, or holders of `access.delegate` within their unit — bounded by `delegationProblem` in `src/lib/rbac/delegation.ts` (own units only, unit-limited roles, never beyond what they hold there, not themselves, target must be a unit member). Last-Super-Admin and self-removal guards live in `src/actions/access.ts`.
- Member contact fields (email/phone/WhatsApp/address) need `members.contact` (subject `MemberContact`, unit-aware). `src/actions/members.ts` blanks them server-side (`redactContact`); keep any new member query that returns them going through it. Editing a member requires contact access (the form would otherwise wipe them).
- "View as": a Super Admin's `phanet.preview_as` cookie swaps in another user's grants in `getAbilityContext` (ignored for anyone else). Previews are read-only — `requirePermission` blocks non-read actions; call `assertNotPreviewing()` in any mutation that doesn't go through it.
- When adding an admin page, add it to `src/app/admin/_components/admin-routes.ts` (sidebar/palette filtering). Run `pnpm tsx scripts/rbac-check.ts` — it tests the policy and flags actions/pages without a permission check.

### Payments

Default currency is **GHS** (Paystack is the primary provider for Ghana).

### Finance ledger

`Income` / `Expense` rows are never deleted — void them (`voidedAt` + `voidReason`) and filter `voidedAt: null` in every total. Expenses only count as spent once `PAID`. Ledger math lives in `src/lib/finance-summary.ts` (integer pesewas); check it with `pnpm tsx scripts/finance-check.ts`. A pledge's `confirmedAmount` is synced from its linked incomes (`syncCommitment` in `src/lib/finance-ledger.ts`). Online gifts (`/give`, pledge "Pay now") become Income only via `settlePaymentIntent` (`src/lib/payments/settle.ts`), which re-verifies with the provider and is idempotent — never write Income from a webhook payload directly. Budgets store only the plan; spend is always computed (`budgetActuals`). Annual giving statements (`src/lib/statements.ts`) only include Income linked to a `Member`. Monthly gifts (`RecurringGift`, card only) are charged by `/api/cron/recurring-giving` (needs `CRON_SECRET`): it claims the month by advancing `nextChargeAt` *before* charging, then settles through `settlePaymentIntent` — keep that order to avoid double charges; schedule rules are in `src/lib/recurring.ts`.

### Chat assistant ("Elim")

The system prompt in `src/lib/elim.ts` (shared by the website chat and the WhatsApp bot in `src/lib/whatsapp-bot.ts`, which only appends to it) plus the knowledge base in `src/lib/knowledge-base.ts` enforce a strict topical scope (PHANET + Christian faith only) and explicit jailbreak resistance. **Do not weaken these guardrails** when editing the prompt — the refusal language is intentional.

### Admin data questions ("Ask")

`/admin/ask` and WhatsApp `/ask …` (from a number linked on that page via a `LINK <code>` message; see `src/lib/whatsapp-admin.ts`) share `askAdminStream` in `src/lib/admin-ask.ts`. The web streams it as NDJSON from `/admin/ask/stream` (a route, because it streams), while WhatsApp collects it whole with `askAdmin`. It is **read-only**: the model can only call the tools listed there, tools only read, and it never writes SQL. Don't add write tools or raw-SQL tools. Each tool declares `need: [action, Subject]`. It is only offered when `scopeOf` allows it, and runs again through that check. Unit-limited admins get a tool only when it sets `unitAware` and narrows by the scope. Never return contact fields. Breakdown and "who…" questions go through `analyze` in `src/lib/ask-analytics.ts` (filter / group by up to 2 / sum / list), fed by per-record facts. Add a new dimension there rather than a new tool. WhatsApp answers are stored as a placeholder, never the data. `/ask` opens a 15-minute session: follow-ups skip the prefix and `/done` ends it. Its turns sit in the `verification` table with an expiry and are deleted when the session ends, unlinks or is revoked. Links expire after `LINK_DAYS`, and Super Admins can revoke them on `/admin/ask`. The floating bar (`src/app/admin/_components/ask-bar.tsx`) is hidden per browser by the `phanet.ask_bar` cookie. Self-check: `pnpm tsx scripts/ask-check.ts`.

### Analytics

`/admin/analytics/*` (was Reports; `/admin/reports/*` redirects) is gated on `read Report`; permission keys stay `reports.view`/`reports.export`. Data comes from `src/lib/reports.ts`. The Geography map counts only linked locations (`countryId`/`regionId`/`cityId`, never the text `country` column, which defaults to "Ghana") and shows counts only, never individual people. Map shapes are static files in `public/geo/`, built by `pnpm tsx scripts/build-geo.ts`. Each country zooms to its first-level regions (`public/geo/regions/XX.json`, geoBoundaries, credit shown on the map). Region names are matched with `regionKey`; members in regions without a matching shape show as town bubbles. Self-check: `pnpm tsx scripts/geo-analytics-check.ts`.

### Missing booking details

`src/lib/missing-details.ts` finds confirmed bookings with blank required answers (by the form's own rules, so late-added questions are covered) and powers Registrations → Missing details. Reminders are sent by an admin, never by a cron, and claim `EventRegistration.detailsRemindedAt` first. The `arrival_date` question's `minDate`/`maxDate` come from the event dates on save (`withEventDayOptions`). Self-checks: `pnpm tsx scripts/missing-details-check.ts`, and `scripts/missing-details-send-check.ts` (local test DB).

### Check-in

Camp sessions are `Service` rows with an `eventId`; one row per event has `isArrival` (id `arrival_<eventId>`, made by `ensureArrival`). Everyone checked in anywhere is an `Attendance` row, and every write goes through `saveCheckIns` in `src/lib/check-in.ts`: the **earliest** time wins, and staff screens send a tap's *age*, never a clock time. The one exception is a staff correction (`setCheckInTime`, from the shared `EditAttendance` dialog), which adds a check-in or replaces its time with one typed in Ghana time. Read arrivals from attendance, not `EventAttendee.checkedInAt` (legacy). People without a booking are a `Member` plus attendance only, never an `EventRegistration`. Ordinary-service figures must filter `service.eventId = null`.

- `/admin/check-in` needs only `services.checkin`; the event's Attendance tab uses `services.view` (checked-in list, analytics), plus `events.view` for the "No check-in yet" list, `services.manage` (timetable, links) and `events.export` (CSV). Never name a team, unit or role in this code.
- Staff can check in at any time, but are asked first when it's too soon (`isEarly` in `src/lib/check-in-window.ts`, `EarlyCheckIn` dialog). Never block: helpers come early.
- Self check-in for a session opens at its planned start (`selfOpenSessions`), never before: early birds are rewarded, so anyone checked in ahead of the start must have been seen by staff. Staff screens open an hour earlier (`openSessions`).
- The check-in screen must keep working without a signal: talk to the server only through actions (no `router.refresh()`), and keep unsaved taps in `localStorage` (`unsaved.ts`).
- Self check-in (`/check-in/<code>` hall, `/check-in/<code>/arrive` gate, `src/actions/self-check-in.ts`) is public: same reply for every failure, never say who is already in, surnames cut to an initial (`shortName`), and look people up again on save. People search by name or phone and pick themselves from the list. At the gate people can say when they arrived (`arrivalDays`: from the day before the event, never the future).
- Analytics (`src/lib/attendance-analytics.ts`): a missing check-in is not an absence. Say "no check-in recorded", and show person-to-person patterns only at `GOOD_COVERAGE` of the headcount.

Self-checks: `pnpm tsx scripts/attendance-check.ts`, and `scripts/check-in-flow-check.ts` (local test DB).

### Automatic messages

Never hardcode the wording of a message the site sends on its own (reminders, crons). Add it to `SYSTEM_TEMPLATES` in `src/lib/messaging/system-templates.ts`, seed its wording with a migration (see `20261129170000_automatic_message_templates`), read it with `loadSystemTemplate` (skip sending when it returns null), render emails with `renderSystemEmail` (code-built pieces like booking lists or detail tables go in `html`/`blocks`, placed by `{{name}}`), and log sends with `logAutoSend`. Self-check: `pnpm tsx scripts/system-templates-check.ts`. Sign-in, verification-code and invite emails stay in code on purpose.

### Vercel quota

The site must fit Vercel's free tier. Show pictures from other hosts with `@/app/components/remote-image`, not `next/image` (Cloudinary does the resizing; self-check: `pnpm tsx scripts/cloudinary-resize-check.ts`). Public content pages are cached, not `force-dynamic`: any mutation that changes one must `revalidatePath` it. Files in `public/images` and `public/videos` are cached by browsers for 30 days, so give a replacement a new file name.

### Styling

Tailwind v4 via `@tailwindcss/postcss` — there is no `tailwind.config`; tokens live in `src/app/globals.css`.

## Gotchas

- The Prisma output dir (`src/app/generated/prisma`) is inside `src/app`. It's gitignored but Next.js will still scan it — don't put route files near it.
- The `pnpm-workspace.yaml` exists but the repo is currently a single package; treat it as a workspace-aware install (`pnpm install` from this directory).
- `proxy.ts` (not `middleware.ts`) is the Next 16 rename — don't add a parallel `middleware.ts`.
- After editing `schema.prisma`, both `prisma generate` AND a migration are usually needed; the generated client is committed-out via `.gitignore` but type-checked from `src/app/generated/prisma`.
