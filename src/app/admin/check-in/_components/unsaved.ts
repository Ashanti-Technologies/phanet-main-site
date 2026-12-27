// Taps not saved yet, kept in localStorage so a lost signal, a reload or an expired
// login never loses who came or when. One list per browser, across sessions and events.
import { useSyncExternalStore } from "react";

export type Tap = {
  serviceId: string;
  memberId: string;
  name: string;
  /** When they were tapped, by this device's clock (sent as an age, so a wrong clock doesn't matter) */
  at: number;
};

const KEY = "phanet.check-in.unsaved";
const EMPTY: Tap[] = [];
let cache: { raw: string | null; taps: Tap[] } = { raw: null, taps: EMPTY };
const listeners = new Set<() => void>();

export function unsaved(): Tap[] {
  const raw = localStorage.getItem(KEY);
  if (raw !== cache.raw) {
    let taps = EMPTY;
    try {
      taps = raw ? JSON.parse(raw) : EMPTY;
    } catch {
      // Unreadable: start again rather than break the screen.
    }
    cache = { raw, taps };
  }
  return cache.taps;
}

function write(taps: Tap[]) {
  localStorage.setItem(KEY, JSON.stringify(taps));
  listeners.forEach((l) => l());
}

const same = (a: Tap, b: Tap) => a.serviceId === b.serviceId && a.memberId === b.memberId;

/** Keeps the first tap for a person. */
export const addTaps = (taps: Tap[]) =>
  write([...unsaved(), ...taps.filter((t) => !unsaved().some((u) => same(u, t)))]);
export const removeTaps = (taps: Tap[]) => write(unsaved().filter((u) => !taps.some((t) => same(u, t))));

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export const useUnsaved = () => useSyncExternalStore(subscribe, unsaved, () => EMPTY);
