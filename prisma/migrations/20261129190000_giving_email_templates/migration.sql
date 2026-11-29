-- Seed the gift receipt and monthly-gift-paused emails' wording (previously hardcoded).
-- Edited at /admin/messages/templates; names are fixed in src/lib/messaging/system-templates.ts.
-- {{details}} is a table built by code. ON CONFLICT: keep any wording an admin already saved.
INSERT INTO "message_template" ("id", "name", "channel", "subject", "body", "variables", "updatedAt") VALUES
(
  'tpl_gift_receipt', 'gift_receipt', 'EMAIL', 'Gift received — {{amount}}',
  $$<h2>Thank you, {{firstName}}!</h2>
<p>Your gift has been received. We are grateful for your generosity and your heart for the kingdom.</p>
{{details}}
<p>Keep this email as your receipt.<br>May God bless you abundantly.<br><strong>The PHANET Team</strong></p>$$,
  ARRAY['firstName', 'amount', 'details'], CURRENT_TIMESTAMP
),
(
  'tpl_monthly_gift_paused', 'monthly_gift_paused', 'EMAIL', 'Your monthly gift is paused',
  $$<h2>Your monthly gift is paused</h2>
<p>Hi {{firstName}}, we tried a few times but couldn't charge your card for your monthly gift, so we've paused it. No money was taken for this month.</p>
{{details}}
<p>If your card has changed or expired, you can set up a new monthly gift at <a href="{{giveUrl}}">{{giveUrl}}</a>.<br>Thank you for your faithful support.<br><strong>The PHANET Team</strong></p>$$,
  ARRAY['firstName', 'giveUrl', 'details'], CURRENT_TIMESTAMP
)
ON CONFLICT ("name") DO NOTHING;
