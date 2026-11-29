-- Seed the automatic messages' wording (previously hardcoded in the senders).
-- Edited at /admin/messages/templates; names are fixed in src/lib/messaging/system-templates.ts.
-- ON CONFLICT: keep any wording an admin already saved.
INSERT INTO "message_template" ("id", "name", "channel", "subject", "body", "variables", "updatedAt") VALUES
(
  'tpl_event_reminder_sms', 'event_reminder_sms', 'SMS', NULL,
  $$Hi {{firstName}}, your {{eventTitle}} registration isn't finished yet. Your answers are saved: {{link}}$$,
  ARRAY['firstName', 'eventTitle', 'link'], CURRENT_TIMESTAMP
),
(
  'tpl_event_reminder_email', 'event_reminder_email', 'EMAIL', 'Finish your registration: {{eventTitle}}',
  $$<p>Hi {{firstName}},</p>
<p>You started registering for <strong>{{eventTitle}}</strong> but haven't finished yet.
Everything you filled in is saved, so it only takes a minute to complete.</p>
<p><a href="{{link}}">Finish my registration</a></p>
<p>Registration closes on {{closesOn}}.</p>$$,
  ARRAY['firstName', 'eventTitle', 'link', 'closesOn'], CURRENT_TIMESTAMP
),
(
  'tpl_guest_reminder_sms', 'guest_reminder_sms', 'SMS', NULL,
  $$Hi {{firstName}}, Elim Hour starts tonight at {{time}} GMT. Watch live on YouTube: {{link}} - We're glad you're joining us! PHANET$$,
  ARRAY['firstName', 'time', 'link'], CURRENT_TIMESTAMP
),
(
  'tpl_guest_reminder_email', 'guest_reminder_email', 'EMAIL', 'See you at Elim Hour tonight',
  $$<p>Hi {{firstName}},</p>
<p>We're so glad you're joining us. <strong>Elim Hour starts tonight at {{time}} GMT</strong>
and runs for about 90 minutes: worship, a message from the Word, and intercession together.</p>
<p><a href="{{link}}">Watch live on YouTube</a> (no account needed).</p>
<p>See you there,<br/>The PHANET family</p>$$,
  ARRAY['firstName', 'time', 'link'], CURRENT_TIMESTAMP
)
ON CONFLICT ("name") DO NOTHING;
