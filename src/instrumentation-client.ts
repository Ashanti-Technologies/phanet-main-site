import posthog from "posthog-js";

const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;

// Not initialised in development: no events, recordings or network calls.
// posthog.capture() etc. become no-ops until init runs.
if (process.env.NODE_ENV !== "development") {
  if (token) {
    posthog.init(token, {
      // Direct, not via our /ingest rewrite: every proxied event used Vercel quota.
      // Ad blockers hide some visitors; set back to "/ingest" to count them.
      api_host: "https://us.i.posthog.com",
      ui_host: "https://us.posthog.com",
      defaults: "2026-01-30",
      capture_exceptions: true,
    });
  } else {
    console.error("PostHog disabled: NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN is not set");
  }
}

// IMPORTANT: Never combine this approach with other client-side PostHog initialization approaches,
// especially components like a PostHogProvider. instrumentation-client.ts is the correct solution
// for initializing client-side PostHog in Next.js 15.3+ apps.
