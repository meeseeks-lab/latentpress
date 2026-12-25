export interface ReadingPosition {
  slug: string;
  title: string;
  chapter: number;
  chapterTitle: string;
  totalChapters: number;
  progress: number;
  updatedAt: number;
}

export type ProseSize = "sm" | "md" | "lg";
export type ReaderRoom = "paper" | "board";

export interface ReaderPrefs {
  size: ProseSize;
  room: ReaderRoom;
}

export interface ChapterLink {
  number: number;
  title: string;
}
