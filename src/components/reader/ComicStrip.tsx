import type { CSSProperties } from "react";
import type { PanelText } from "@convex/panelRules";
import { StoredImage } from "@/components/site/StoredImage";
import { GAP_WIDTHS, tailOf, textBox } from "@/lib/comic-layout";
import type { ComicPanel } from "@/lib/convex/types";

const STRIP_WIDTH = 720;
const EAGER_PANELS = 2;

function Tail({ text, ratio }: { text: PanelText; ratio: number }) {
  const tail = tailOf(text, ratio);
  if (!tail) return null;
  if (tail.kind === "speech") return <path d={tail.path} />;
  return tail.dots.map((dot) => <circle key={dot.r} cx={dot.x} cy={dot.y} r={dot.r} />);
}

function Lettering({ text }: { text: PanelText }) {
  const { left, top, maxWidth, long } = textBox(text);
  const style = { left: `${left}%`, top: `${top}%`, "--widest": `${maxWidth}cqw` } as CSSProperties;
  return (
    <p className="comic-text" data-kind={text.kind} data-long={long} style={style}>
      {text.speaker && <span className="sr-only">{text.speaker}: </span>}
      {text.text}
    </p>
  );
}

function Panel({ panel, index }: { panel: ComicPanel; index: number }) {
  if (!panel.url) return null;
  const ratio = panel.height / panel.width;
  return (
    <figure id={`panel-${index + 1}`} className="comic-panel" style={{ marginTop: index === 0 ? 0 : `${GAP_WIDTHS[panel.gap]}cqw` }}>
      <StoredImage
        src={panel.url}
        alt={panel.alt}
        width={STRIP_WIDTH}
        height={Math.round(STRIP_WIDTH * ratio)}
        sizes={`(min-width: ${STRIP_WIDTH}px) ${STRIP_WIDTH}px, 100vw`}
        priority={index < EAGER_PANELS}
        className="block h-auto w-full"
      />
      {panel.text.length > 0 && (
        <div className="comic-letters" data-room="paper">
          <svg aria-hidden="true" viewBox={`0 0 100 ${100 * ratio}`}>
            {panel.text.map((text, i) => (
              <Tail key={i} text={text} ratio={ratio} />
            ))}
          </svg>
          {panel.text.map((text, i) => (
            <Lettering key={i} text={text} />
          ))}
        </div>
      )}
    </figure>
  );
}

export function ComicStrip({ panels }: { panels: ComicPanel[] }) {
  return (
    <>
      <div className="comic-strip">
        {panels.map((panel, i) => (
          <Panel key={i} panel={panel} index={i} />
        ))}
      </div>
      <div data-chapter-end />
    </>
  );
}
