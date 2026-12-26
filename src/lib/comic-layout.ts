import type { Gap, PanelText, Point } from "@convex/panelRules";

// Everything here is in percent of the panel's width, so lettering keeps its place and
// proportion from a phone to a desktop.
const EDGE = 14;
const TAIL_BASE = 3;
const TAIL_BEND = 0.12;
const WIDEST: Record<PanelText["kind"], number> = { speech: 50, thought: 50, caption: 76, sound: 70 };
const LONG_TEXT = 60;

export const GAP_WIDTHS: Record<Gap, number> = { none: 0, small: 8, medium: 25, large: 75 };

export interface TextBox {
  left: number;
  top: number;
  maxWidth: number;
  long: boolean;
}

export type Tail = { kind: "speech"; path: string } | { kind: "thought"; dots: { x: number; y: number; r: number }[] };

const round = (n: number): number => Math.round(n * 100) / 100;

// A balloon near the edge gets narrower instead of leaving the picture.
export function textBox(text: PanelText): TextBox {
  const left = Math.min(100 - EDGE, Math.max(EDGE, text.x));
  const room = 2 * Math.min(left, 100 - left) - 2;
  return { left, top: text.y, maxWidth: Math.min(WIDEST[text.kind], room), long: text.text.length > LONG_TEXT };
}

// Runs from the middle of the balloon, which covers its base, to the speaker's mouth.
export function tailOf(text: PanelText, ratio: number): Tail | null {
  if (!text.tail) return null;
  const from: Point = { x: textBox(text).left, y: text.y * ratio };
  const to: Point = { x: text.tail.x, y: text.tail.y * ratio };
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;

  if (text.kind === "thought") {
    const dots = [[0.7, 1.7], [0.84, 1.2], [0.96, 0.8]].map(([t, r]) => ({ x: round(from.x + dx * t), y: round(from.y + dy * t), r }));
    return { kind: "thought", dots };
  }
  const [nx, ny] = [-dy / length, dx / length];
  const bend = length * TAIL_BEND * (dx < 0 ? 1 : -1);
  const at = (point: Point): string => `${round(point.x)} ${round(point.y)}`;
  const side = (offset: number): Point => ({ x: from.x + nx * offset, y: from.y + ny * offset });
  const middle = (offset: number): Point => ({
    x: from.x + dx / 2 + nx * (bend + offset),
    y: from.y + dy / 2 + ny * (bend + offset),
  });
  const half = TAIL_BASE / 2;
  return {
    kind: "speech",
    path: `M${at(side(TAIL_BASE))} Q${at(middle(half))} ${at(to)} Q${at(middle(-half))} ${at(side(-TAIL_BASE))}Z`,
  };
}
