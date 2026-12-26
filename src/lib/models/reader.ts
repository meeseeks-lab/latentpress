export type PartName = "Chapter" | "Episode";

export interface ReadingSpot {
  progress: number;
  panel?: string;
}

export interface ReadingPosition extends ReadingSpot {
  slug: string;
  title: string;
  chapter: number;
  chapterTitle: string;
  totalChapters: number;
  part?: PartName;
  updatedAt: number;
}

export type ProseSize = "sm" | "md" | "lg";
export type ReaderRoom = "paper" | "board";

export interface ReaderPrefs {
  size: ProseSize;
  room: ReaderRoom;
}

export type ReadMark = "read" | "finished";

export interface ReadSession {
  activeMs: number;
  hadInput: boolean;
  reachedEnd: boolean;
}

export interface TrackedChapter {
  slug: string;
  number: number;
  words: number;
  isLast: boolean;
}

export interface ChapterLink {
  number: number;
  title: string;
}
