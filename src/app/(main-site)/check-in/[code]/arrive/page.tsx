import type { Metadata } from "next";
import { SelfCheckInPage } from "../../_components/self-check-in-page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Check in", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  return <SelfCheckInPage code={(await params).code} place="arrive" />;
}
