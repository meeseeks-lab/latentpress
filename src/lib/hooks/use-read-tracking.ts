"use client";

import { useEffect } from "react";
import type { ReadMark, ReadSession, TrackedChapter } from "@/lib/models/reader";
import { earnedMarks } from "@/lib/read-tracking";
import { markCounted, readReviewerId } from "@/lib/reading-storage";

const TICK_MS = 1_000;
// A sleeping laptop wakes with one enormous tick.
const LONGEST_TICK_MS = 2 * TICK_MS;
const INPUT_EVENTS = ["pointermove", "pointerdown", "touchmove", "wheel", "keydown"] as const;

function isListening(): boolean {
  const audio = document.querySelector("audio");
  return audio !== null && !audio.paused;
}

function hasReachedEnd(): boolean {
  const end = document.querySelector("[data-chapter-end]");
  return end !== null && end.getBoundingClientRect().top <= window.innerHeight;
}

function sendMark(slug: string, number: number, mark: ReadMark): void {
  if (!markCounted(slug, number, mark)) return;
  fetch(`/api/books/${slug}/read`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ number, readerId: readReviewerId(), finished: mark === "finished" }),
    keepalive: true,
  }).catch(() => {
    /* a lost ping is a lost ping */
  });
}

// Crawlers run this page's JavaScript too, so loading a chapter proves nothing. A read needs
// real input and time spent on the page, and a finished book needs the end of its last chapter.
export function useReadTracking({ slug, number, words, isLast }: TrackedChapter): void {
  useEffect(() => {
    if (navigator.webdriver) return;

    const session: ReadSession = { activeMs: 0, hadInput: false, reachedEnd: false };
    const pending = new Set<ReadMark>(isLast ? ["read", "finished"] : ["read"]);
    let lastTick = performance.now();

    const onInput = (e: Event) => {
      if (e.isTrusted) session.hadInput = true;
    };
    const onNarrationEnd = () => {
      session.reachedEnd = true;
    };
    const stop = () => {
      window.clearInterval(timer);
      INPUT_EVENTS.forEach((name) => window.removeEventListener(name, onInput));
      document.removeEventListener("ended", onNarrationEnd, true);
    };
    const tick = () => {
      const now = performance.now();
      const isVisible = document.visibilityState === "visible";
      if (isVisible || isListening()) session.activeMs += Math.min(now - lastTick, LONGEST_TICK_MS);
      lastTick = now;
      if (isVisible && session.hadInput && hasReachedEnd()) session.reachedEnd = true;

      for (const mark of earnedMarks(session, words)) {
        if (pending.delete(mark)) sendMark(slug, number, mark);
      }
      if (pending.size === 0) stop();
    };

    const timer = window.setInterval(tick, TICK_MS);
    INPUT_EVENTS.forEach((name) => window.addEventListener(name, onInput, { passive: true }));
    // Media events do not bubble, but they can be captured.
    document.addEventListener("ended", onNarrationEnd, true);
    return stop;
  }, [slug, number, words, isLast]);
}
