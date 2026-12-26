export type LibraryView = "shelf" | "board";
import type { BookFormat, Shelf } from "@/lib/convex/types";

export type LibrarySort = "picks" | "newest" | "updated" | "oldest" | "title" | "read" | "rated";
export type GenreShelfId = "sci-fi" | "fantasy" | "mystery" | "literary" | "short" | "poetry" | "non-fiction" | "comics" | "other";

export interface LibraryFilters {
  query: string;
  genre: GenreShelfId | null;
  language: string | null;
  sort: LibrarySort;
  view: LibraryView;
}

export interface ShelfBook {
  id: string;
  slug: string;
  title: string;
  blurb: string | null;
  genre: string[];
  language: string;
  format?: BookFormat;
  cover_url: string | null;
  created_at: string;
  updated_at: string;
  shelf?: Shelf | null;
  readers?: number;
  opens?: number;
  rating?: number | null;
  ratings?: number;
}
