import type { ReadMark, ReadSession } from "@/lib/models/reader";

// Four times the pace the site quotes for reading. Anyone faster is not reading.
const SKIM_WORDS_PER_MINUTE = 1_000;
const SHORTEST_READ_MS = 5_000;
const LONGEST_WAIT_MS = 30_000;

export function finishedAfterMs(words: number): number {
  return Math.max(SHORTEST_READ_MS, (words / SKIM_WORDS_PER_MINUTE) * 60_000);
}

export function readAfterMs(words: number): number {
  return Math.min(LONGEST_WAIT_MS, finishedAfterMs(words));
}

export function earnedMarks({ activeMs, hadInput, reachedEnd }: ReadSession, words: number): ReadMark[] {
  if (!hadInput || activeMs < readAfterMs(words)) return [];
  return reachedEnd && activeMs >= finishedAfterMs(words) ? ["read", "finished"] : ["read"];
}
