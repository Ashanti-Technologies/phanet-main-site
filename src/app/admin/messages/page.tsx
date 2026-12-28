import { redirect } from "next/navigation";
import { can } from "@/lib/auth-guard";

/** Lands on the first Messages page this admin may open. */
export default async function MessagesIndex() {
  if (await can("send", "Message")) redirect("/admin/messages/compose");
  if (await can("read", "MessageBatch")) redirect("/admin/messages/batches");
  redirect("/admin/messages/templates");
}
