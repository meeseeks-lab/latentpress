export type ChapterBlock =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string; dialogue: boolean }
  | { kind: "quote"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "break" };

export interface TextRun {
  text: string;
  strong: boolean;
  em: boolean;
  code: boolean;
}
