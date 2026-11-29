import { log } from "./logger";
import { getMessagingService } from "./messaging";
import { BrandButton, DetailList } from "./email-templates/_layout/EmailLayout";
import { loadSystemTemplate, logAutoSend, renderSystemEmail } from "./messaging/system-templates";

const ADMIN_EMAIL =
  process.env.ADMIN_NOTIFICATION_EMAIL || "admin@phanerosisnetwork.com";

interface CommitmentData {
  id: string;
  fullName: string;
  email: string;
  amountCommitted: number | string | { toString(): string };
  country: string;
  churchUnit?: string | null;
  project: {
    id: string;
    title: string;
  };
}

const email = getMessagingService("EMAIL");

const pledgeAmount = (c: CommitmentData) => `GH₵ ${Number(c.amountCommitted).toLocaleString()}`;

/**
 * Tell the admin inbox about a new pledge. Wording: the `pledge_admin_alert`
 * template (/admin/messages/templates).
 */
export async function sendAdminNotification(commitment: CommitmentData) {
  const tpl = await loadSystemTemplate("pledge_admin_alert");
  if (!tpl) return null;
  const adminUrl = `${process.env.BETTER_AUTH_URL ?? ""}/admin/projects/${commitment.project.id}/commitments`;
  const amount = pledgeAmount(commitment);
  const details = [
    { label: "Project", value: commitment.project.title },
    { label: "Donor", value: commitment.fullName },
    { label: "Email", value: commitment.email },
    { label: "Amount", value: amount },
    { label: "Country", value: commitment.country },
    ...(commitment.churchUnit ? [{ label: "Church unit", value: commitment.churchUnit }] : []),
  ];
  const msg = await renderSystemEmail(tpl, {
    vars: { donorName: commitment.fullName, projectTitle: commitment.project.title, amount, adminUrl },
    blocks: {
      details: DetailList({ items: details }),
      button: BrandButton({ href: adminUrl, children: "View commitments dashboard" }),
    },
  });
  const result = await email.send({ to: ADMIN_EMAIL, ...msg });
  if (!result.ok) {
    log.error("email", "admin notification failed", { err: result.error });
  }
  await logAutoSend({
    template: "pledge_admin_alert",
    batchName: "New pledge alert",
    channel: "EMAIL",
    subject: tpl.subject,
    body: tpl.body,
    recipient: ADMIN_EMAIL,
    res: result,
  });
  return result;
}

/**
 * Thank someone for their pledge. Wording: the `pledge_thank_you` template
 * (/admin/messages/templates).
 */
export async function sendDonorConfirmation(commitment: CommitmentData) {
  const tpl = await loadSystemTemplate("pledge_thank_you");
  if (!tpl) return null;
  const amount = pledgeAmount(commitment);
  const msg = await renderSystemEmail(tpl, {
    vars: {
      firstName: commitment.fullName.split(" ")[0] || "Friend",
      fullName: commitment.fullName,
      projectTitle: commitment.project.title,
      amount,
    },
    blocks: {
      details: DetailList({
        items: [
          { label: "Project", value: commitment.project.title },
          { label: "Amount committed", value: amount },
          { label: "Status", value: "Pending confirmation" },
        ],
      }),
    },
  });
  const result = await email.send({ to: commitment.email, ...msg });
  if (!result.ok) {
    log.error("email", "donor confirmation failed", { err: result.error });
  }
  await logAutoSend({
    template: "pledge_thank_you",
    batchName: `Pledge thank-you — ${commitment.project.title}`,
    channel: "EMAIL",
    subject: tpl.subject,
    body: tpl.body,
    recipient: commitment.email,
    res: result,
  });
  return result;
}

/**
 * Receipt for an online gift once the payment provider has confirmed it.
 * Wording: the `gift_receipt` template (/admin/messages/templates).
 */
export async function sendGiftReceipt(gift: {
  to: string;
  fullName: string | null;
  /** Fund name, or "<project> pledge". */
  givenTo: string;
  amount: string;
  reference: string;
  date: string;
}) {
  const tpl = await loadSystemTemplate("gift_receipt");
  if (!tpl) return null;
  const msg = await renderSystemEmail(tpl, {
    vars: {
      firstName: gift.fullName?.split(" ")[0] || "Friend",
      amount: gift.amount,
      givenTo: gift.givenTo,
      date: gift.date,
      reference: gift.reference,
    },
    blocks: {
      details: DetailList({
        items: [
          { label: "Amount", value: gift.amount },
          { label: "Given to", value: gift.givenTo },
          { label: "Date", value: gift.date },
          { label: "Reference", value: gift.reference },
        ],
      }),
    },
  });
  const result = await email.send({ to: gift.to, ...msg });
  if (!result.ok) {
    log.error("email", "gift receipt failed", { err: result.error });
  }
  await logAutoSend({
    template: "gift_receipt",
    batchName: "Gift receipts",
    channel: "EMAIL",
    subject: tpl.subject,
    body: tpl.body,
    recipient: gift.to,
    res: result,
  });
  return result;
}

/**
 * Tell a giver their monthly gift stopped after repeated declined charges.
 * Wording: the `monthly_gift_paused` template (/admin/messages/templates).
 */
export async function sendMonthlyGiftPaused(gift: {
  to: string;
  fullName: string;
  amount: string;
  fund: string;
  giveUrl: string;
}) {
  const tpl = await loadSystemTemplate("monthly_gift_paused");
  if (!tpl) return null;
  const msg = await renderSystemEmail(tpl, {
    vars: {
      firstName: gift.fullName.split(" ")[0] || "Friend",
      amount: gift.amount,
      fund: gift.fund,
      giveUrl: gift.giveUrl,
    },
    blocks: {
      details: DetailList({
        items: [
          { label: "Monthly gift", value: gift.amount },
          { label: "Given to", value: gift.fund },
        ],
      }),
    },
  });
  const result = await email.send({ to: gift.to, ...msg });
  if (!result.ok) {
    log.error("email", "monthly gift paused email failed", { err: result.error });
  }
  await logAutoSend({
    template: "monthly_gift_paused",
    batchName: "Monthly gift paused",
    channel: "EMAIL",
    subject: tpl.subject,
    body: tpl.body,
    recipient: gift.to,
    res: result,
  });
  return result;
}
