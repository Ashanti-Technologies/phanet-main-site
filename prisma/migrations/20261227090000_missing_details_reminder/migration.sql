-- When the booker was last asked to fill in missing details (src/lib/missing-details.ts).
ALTER TABLE "event_registration" ADD COLUMN "detailsRemindedAt" TIMESTAMP(3);

-- Wording, edited at /admin/messages/templates; names are fixed in src/lib/messaging/system-templates.ts.
-- ON CONFLICT: keep any wording an admin already saved.
INSERT INTO "message_template" ("id", "name", "channel", "subject", "body", "variables", "updatedAt") VALUES
(
  'tpl_event_missing_details_sms', 'event_missing_details_sms', 'SMS', NULL,
  $${{eventTitle}} registration: Hi {{firstName}}, please check your booking: {{items}}. Update it by {{closesOn}}: {{link}}$$,
  ARRAY['firstName', 'eventTitle', 'items', 'link', 'closesOn', 'email'], CURRENT_TIMESTAMP
),
(
  'tpl_event_missing_details_email', 'event_missing_details_email', 'EMAIL', 'Please check your registration: {{eventTitle}}',
  $$<p>Hi {{firstName}},</p>
<p>You're registered for <strong>{{eventTitle}}</strong>. A few details on your booking need your attention:</p>
{{items}}
<p>It only takes a minute:</p>
<ol>
<li><a href="{{link}}">Open your booking</a> and sign in with {{email}}.</li>
<li>Press <strong>Next</strong>. Any question that still needs an answer is highlighted.</li>
<li>On the Review step, press <strong>Save changes</strong>.</li>
</ol>
<p>Please do this by {{closesOn}}.</p>$$,
  ARRAY['firstName', 'eventTitle', 'items', 'link', 'closesOn', 'email'], CURRENT_TIMESTAMP
)
ON CONFLICT ("name") DO NOTHING;
