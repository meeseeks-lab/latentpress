import type { ReadingPosition, ReadingSpot } from "@/lib/models/reader";

// A quarter of the way down the screen is where the eye is.
const EYE_LINE = 0.25;
const FINISHED = 0.95;

// A comic has ratings and reports under it, so it is finished at its last panel and not at
// the bottom of the page.
export function readingSpot(): ReadingSpot {
  const strip = document.querySelector(".comic-strip");
  const end = strip ? strip.getBoundingClientRect().bottom + window.scrollY : document.documentElement.scrollHeight;
  const max = end - window.innerHeight;
  const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1;
  if (!strip) return { progress };
  const line = window.innerHeight * EYE_LINE;
  const passed = Array.from(strip.children).filter((panel) => panel.getBoundingClientRect().top <= line);
  return { progress, panel: passed.at(-1)?.id };
}

export function resumeHref({ slug, chapter, progress, panel }: Pick<ReadingPosition, "slug" | "chapter" | "progress" | "panel">): string {
  const spot = panel && progress <= FINISHED ? `#${panel}` : "";
  return `/book/${slug}/chapter/${chapter}${spot}`;
}
