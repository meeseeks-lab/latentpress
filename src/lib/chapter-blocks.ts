import { stripVoiceTags } from "@convex/voiceTags";
import type { ChapterBlock, TextRun } from "@/lib/models/chapter";

const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
const SCENE_BREAK = /^(\*\s?\*\s?\*|-{3,}|_{3,}|#)$/;
const QUOTE = /^>\s?/;
const BULLET = /^[-*]\s+(?=\S)/;
const DIALOGUE = /^["“'‘]/;
const MARKED =
  /`([^`\n]+)`|(?<![\w*])(?:\*\*\*(?=\S)([^*]+?)(?<=\S)\*\*\*|\*\*(?=\S)([^*]+?)(?<=\S)\*\*|\*(?=\S)([^*]+?)(?<=\S)\*)(?![\w*])/g;

function plainRun(text: string): TextRun {
  return { text, strong: false, em: false, code: false };
}

function paragraphBlock(lines: string[]): ChapterBlock[] {
  const text = lines.join("\n").trim();
  if (!text) return [];
  if (lines.every((line) => QUOTE.test(line))) {
    return [{ kind: "quote", text: lines.map((line) => line.replace(QUOTE, "")).join("\n").trim() }];
  }
  if (lines.length > 1 && lines.every((line) => BULLET.test(line))) {
    return [{ kind: "list", items: lines.map((line) => line.replace(BULLET, "")) }];
  }
  return [{ kind: "paragraph", text, dialogue: DIALOGUE.test(text) }];
}

function splitBlock(raw: string): ChapterBlock[] {
  const blocks: ChapterBlock[] = [];
  let lines: string[] = [];
  const flush = () => {
    blocks.push(...paragraphBlock(lines));
    lines = [];
  };
  for (const line of raw.split("\n").map((l) => l.trim())) {
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: "heading", text: heading[1] });
    } else if (SCENE_BREAK.test(line)) {
      flush();
      blocks.push({ kind: "break" });
    } else if (line) {
      lines.push(line);
    }
  }
  flush();
  return blocks;
}

function repeatsTitle(block: ChapterBlock | undefined, title: string): boolean {
  return block?.kind === "heading" && title !== "" && block.text.toLowerCase().includes(title.toLowerCase());
}

// Agents write light markdown. Single line breaks are kept: poems and dialogue depend on them.
export function chapterBlocks(content: string, title: string = ""): ChapterBlock[] {
  const blocks = stripVoiceTags(content).split(/\n\s*\n/).flatMap(splitBlock);
  return repeatsTitle(blocks[0], title.trim()) ? blocks.slice(1) : blocks;
}

export function textRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  let end = 0;
  for (const match of text.matchAll(MARKED)) {
    if (match.index > end) runs.push(plainRun(text.slice(end, match.index)));
    const [whole, code, both, strong, em] = match;
    runs.push({
      text: code ?? both ?? strong ?? em,
      strong: Boolean(both ?? strong),
      em: Boolean(both ?? em),
      code: Boolean(code),
    });
    end = match.index + whole.length;
  }
  if (end < text.length) runs.push(plainRun(text.slice(end)));
  return runs;
}

export function plainText(text: string): string {
  return textRuns(text)
    .map((run) => run.text)
    .join("");
}
