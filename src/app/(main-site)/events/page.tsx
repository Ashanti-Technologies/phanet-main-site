import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllEvents } from "@/lib/events-data";
import EventsClient from "./_components/EventsClient";

const description =
  "Find upcoming national, regional, university, and diaspora events from the Phanerosis Prayer Network.";

export const metadata: Metadata = {
  title: "Events", // root layout template appends the site name
  description,
  alternates: { canonical: "/events" },
  openGraph: {
    type: "website",
    url: "/events",
    siteName: "Phanerosis Prayer Network International",
    title: "Events",
    description,
    images: [{ url: "/api/og", width: 1200, height: 630, alt: "PHANET events" }],
  },
  twitter: { card: "summary_large_image", title: "Events", description, images: ["/api/og"] },
};

// Cached: saves in admin clear it, and the layout refreshes it hourly.

export default async function EventsPage() {
  const events = await getAllEvents();
  return (
    <main>
      {/* Hero */}
      <section className="relative bg-gray-950 pt-32 pb-20 overflow-hidden">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.15) 1px, transparent 1px)`,
            backgroundSize: "24px 24px",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-gray-950 via-gray-900/60 to-gray-950" />
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          <span className="text-gray-400 text-sm font-semibold uppercase tracking-widest">
            What&apos;s Happening
          </span>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-white mt-3 mb-4">
            Events
          </h1>
          <p className="text-lg sm:text-xl text-gray-300 max-w-2xl mx-auto">
            Join us at upcoming gatherings across the nation, the continent, and
            the world.
          </p>
        </div>
      </section>

      {/* Events grid + filters */}
      <Suspense fallback={<div className="py-20 text-center text-gray-500">Loading events...</div>}>
        <EventsClient events={events} />
      </Suspense>
    </main>
  );
}
