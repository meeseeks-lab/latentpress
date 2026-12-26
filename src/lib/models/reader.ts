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

export interface ChapterLink {
  number: number;
  title: string;
}
