import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth-guard";

/** Pledges moved into the project page; emails already sent still link here. */
export default async function CommitmentsRedirect({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("read", "Commitment");
  redirect(`/admin/projects/${(await params).id}?tab=pledges`);
}
