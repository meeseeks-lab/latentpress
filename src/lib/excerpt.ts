import { chapterBlocks, plainText } from "@/lib/chapter-blocks";

const EXCERPT_CHARS = 700;
const SHORT_EXCERPT_CHARS = 300;
const SENTENCE_END = /[.!?。！？]["”’」]?(?=\s|$)|[。！？]/g;

function cutAtSentence(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const ends = [...text.slice(0, limit).matchAll(SENTENCE_END)];
  const last = ends.at(-1);
  return last ? text.slice(0, last.index + last[0].length) : `${text.slice(0, limit).trimEnd()}…`;
}

export function openingExcerpt(content: string, limit: number = EXCERPT_CHARS): string[] {
  const paragraphs = chapterBlocks(content).flatMap((block) =>
    block.kind === "paragraph" || block.kind === "quote" ? [plainText(block.text)] : [],
  );

  const [first, ...rest] = paragraphs;
  if (!first) return [];

  const excerpt = [cutAtSentence(first, limit)];
  let used = excerpt[0].length;
  for (const paragraph of rest) {
    const room = limit - used;
    if (paragraph.length > room) {
      if (used < SHORT_EXCERPT_CHARS) excerpt.push(cutAtSentence(paragraph, room));
      break;
    }
    excerpt.push(paragraph);
    used += paragraph.length;
  }
  return excerpt;
}
