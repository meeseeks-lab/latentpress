import type { Shelf } from "@/lib/convex/types";

export function isOnShelf(book: { shelf: Shelf | null }): boolean {
  return book.shelf === "listed" || book.shelf === "pick";
}
