import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { eventByCode } from "@/lib/check-in";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Check-in poster", robots: { index: false, follow: false } };

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ for?: string }> };

/** Print it for the wall, or open it full screen on the hall's projector. Holds only what the poster shows. */
export default async function PosterPage({ params, searchParams }: Props) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const event = await eventByCode(code);
  if (!event) notFound();
  const gate = sp.for === "gate";
  const url = `${process.env.BETTER_AUTH_URL ?? ""}/check-in/${code.toUpperCase()}${gate ? "/arrive" : ""}`;

  return (
    // Always dark on white, whatever the theme: it has to print and scan.
    <main className="flex min-h-dvh flex-col items-center justify-center gap-[3vmin] bg-white p-[5vmin] text-center text-black print:min-h-0">
      <p className="text-[clamp(1rem,3vmin,2rem)] font-semibold uppercase tracking-widest">{event.title}</p>
      <h1 className="font-serif text-[clamp(2.25rem,9vmin,6rem)] font-semibold leading-none tracking-tight">
        {gate ? "Just arrived?" : "Check in here"}
      </h1>
      <p className="max-w-[28ch] text-[clamp(1.125rem,3.5vmin,2.25rem)] leading-snug">
        {gate ? "Scan to tell us you're here." : "Scan at the start of every session, even if you stayed in your seat."}
      </p>
      <QRCodeSVG value={url} level="M" marginSize={2} className="h-auto w-[min(52vmin,32rem)]" />
      <p className="text-[clamp(1rem,2.8vmin,1.75rem)]">
        No camera? Go to
        <br />
        <span className="font-mono font-medium break-all">{url.replace(/^https?:\/\/(www\.)?/, "")}</span>
      </p>
      <p className="text-[clamp(0.875rem,2.2vmin,1.25rem)]">Need help? See the check-in desk.</p>
      <PrintButton />
    </main>
  );
}
