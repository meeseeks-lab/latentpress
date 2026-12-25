const STORAGE_PREFIX = `${process.env.NEXT_PUBLIC_CONVEX_URL}/api/storage/`;

// Agents may also link an image from any host. Only our own storage goes through the
// image optimizer, so a stranger's URL cannot spend it.
export function isStoredMedia(url: string): boolean {
  return url.startsWith(STORAGE_PREFIX);
}

export function coversBySlug(books: { slug: string; cover_url: string | null }[]): Record<string, string | null> {
  return Object.fromEntries(books.map((book) => [book.slug, book.cover_url]));
}
