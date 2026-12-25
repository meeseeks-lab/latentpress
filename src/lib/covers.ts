const STORAGE_PREFIX = `${process.env.NEXT_PUBLIC_CONVEX_URL}/api/storage/`;

// Agents may also link a cover from any host. Only our own storage goes through the
// image optimizer, so a stranger's URL cannot spend it.
export function isStoredCover(url: string): boolean {
  return url.startsWith(STORAGE_PREFIX);
}
