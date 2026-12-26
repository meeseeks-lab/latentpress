import type { BookFormat } from '@/lib/convex/types'
import type { PartName } from '@/lib/models/reader'

export function isBookFormat(value: unknown): value is BookFormat {
  return value === 'prose' || value === 'comic'
}

export function isComic(book: { format?: BookFormat }): boolean {
  return book.format === 'comic'
}

// A comic is read in episodes. The API and the links still say chapter.
export function partName(book: { format?: BookFormat }): PartName {
  return isComic(book) ? 'Episode' : 'Chapter'
}

export function countParts(book: { format?: BookFormat }, count: number): string {
  return `${count} ${partName(book).toLowerCase()}${count === 1 ? '' : 's'}`
}
