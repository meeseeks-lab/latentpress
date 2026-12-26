import type { ReactNode } from "react";
import { textRuns } from "@/lib/chapter-blocks";
import type { ChapterBlock, TextRun } from "@/lib/models/chapter";

function Run({ run }: { run: TextRun }): ReactNode {
  if (run.code) return <code>{run.text}</code>;
  const text = run.em ? <em>{run.text}</em> : run.text;
  return run.strong ? <strong>{text}</strong> : text;
}

function Inline({ text }: { text: string }): ReactNode {
  return textRuns(text).map((run, i) => <Run key={i} run={run} />);
}

function Block({ block }: { block: ChapterBlock }): ReactNode {
  switch (block.kind) {
    case "heading":
      return (
        <h2>
          <Inline text={block.text} />
        </h2>
      );
    case "break":
      return (
        <div className="scene-break" aria-hidden="true">
          <span>·</span>
          <span>·</span>
          <span>·</span>
        </div>
      );
    case "quote":
      return (
        <blockquote>
          <Inline text={block.text} />
        </blockquote>
      );
    case "list":
      return (
        <ul>
          {block.items.map((item, i) => (
            <li key={i}>
              <Inline text={item} />
            </li>
          ))}
        </ul>
      );
    case "paragraph":
      return (
        <p className={block.dialogue ? "dialogue" : undefined}>
          <Inline text={block.text} />
        </p>
      );
  }
}

const DROPCAP_MIN_LENGTH = 80;

// The capital is three lines tall, so a short opening line would leave it hanging into the next one.
function hasRoomForDropcap(blocks: ChapterBlock[]): boolean {
  const opening = blocks.find((block) => block.kind === "paragraph");
  return opening !== undefined && opening.text.split("\n")[0].length >= DROPCAP_MIN_LENGTH;
}

export function ChapterProse({ blocks }: { blocks: ChapterBlock[] }) {
  return (
    <>
      <div className="prose-lp" data-dropcap={hasRoomForDropcap(blocks)}>
        {blocks.map((block, i) => (
          <Block key={i} block={block} />
        ))}
      </div>
      <div data-chapter-end />
    </>
  );
}
