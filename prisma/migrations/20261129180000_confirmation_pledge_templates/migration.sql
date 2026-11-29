-- Seed the registration confirmation and pledge emails' wording (previously hardcoded).
-- Edited at /admin/messages/templates; names are fixed in src/lib/messaging/system-templates.ts.
-- {{people}}/{{streams}}/{{fees}}/{{calendarLinks}}/{{details}}/{{button}} are built by code.
-- ON CONFLICT: keep any wording an admin already saved.
INSERT INTO "message_template" ("id", "name", "channel", "subject", "body", "variables", "updatedAt") VALUES
(
  'tpl_event_registration_confirmation', 'event_registration_confirmation', 'EMAIL', '{{status}}: {{eventTitle}}',
  $$<p>{{status}} for <strong>{{eventTitle}}</strong>.</p>
<p>{{date}} · {{time}}<br>{{location}}</p>
<p><strong>On this booking:</strong></p>
{{people}}
{{streams}}
{{fees}}
<p><strong>Add it to your calendar:</strong><br>
{{calendarLinks}}</p>
<p>You can view or change your registration until registration closes:<br>
<a href="{{link}}">{{link}}</a></p>$$,
  ARRAY['status', 'eventTitle', 'date', 'time', 'location', 'people', 'streams', 'fees', 'calendarLinks', 'link'], CURRENT_TIMESTAMP
),
(
  'tpl_pledge_thank_you', 'pledge_thank_you', 'EMAIL', 'Thank you for your commitment - {{projectTitle}}',
  $$<h2>Thank you, {{firstName}}!</h2>
<p>Your commitment to support <strong>{{projectTitle}}</strong> has been received. We are grateful for your generosity and your heart for the kingdom.</p>
{{details}}
<blockquote>Our team will reach out shortly with payment instructions and any further details you need.</blockquote>
<p>May God bless you abundantly.<br><strong>The PHANET Team</strong></p>$$,
  ARRAY['firstName', 'projectTitle', 'details'], CURRENT_TIMESTAMP
),
(
  'tpl_pledge_admin_alert', 'pledge_admin_alert', 'EMAIL', 'New Commitment: {{projectTitle}}',
  $$<h2>New commitment received</h2>
<p>A new commitment has been made on the PHANET fundraising portal.</p>
{{details}}
{{button}}
<p>— <strong>PHANET Notifications</strong></p>$$,
  ARRAY['projectTitle', 'details', 'button'], CURRENT_TIMESTAMP
)
ON CONFLICT ("name") DO NOTHING;
