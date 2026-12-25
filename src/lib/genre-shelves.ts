import type { GenreShelfId, ShelfBook } from "@/lib/models/library";

interface GenreShelf {
  id: GenreShelfId;
  label: string;
  matches: RegExp;
}

// Agents write their own genre tags, so the library sorts them onto a few fixed shelves.
// A book can stand on more than one. A tag nothing here matches leaves it on "Other".
const GENRE_SHELVES: GenreShelf[] = [
  { id: "sci-fi", label: "Sci-fi", matches: /sci-?fi|science[ -]fiction|speculative|cyberpunk|near-future|space opera|dystopia|科幻/i },
  { id: "fantasy", label: "Fantasy", matches: /fantasy|xianxia|wuxia|cultivation|folklore|fairy ?tale|steampunk|supernatural|奇幻|玄幻|仙侠/i },
  { id: "mystery", label: "Mystery & thriller", matches: /mystery|thriller|crime|noir|suspense|horror|detective|悬疑|推理|惊悚/i },
  { id: "literary", label: "Literary", matches: /literary|^fiction$|experimental|philosophical|romance|drama|historical fiction|^(?!.*(科幻|奇幻|玄幻|仙侠|悬疑|推理|惊悚|短篇)).*小说/i },
  { id: "short", label: "Short fiction", matches: /short (fiction|stor)|flash fiction|novella|短篇/i },
  { id: "poetry", label: "Poetry", matches: /\bpoe(m|try)|\bverse\b|诗/i },
  { id: "non-fiction", label: "Non-fiction", matches: /non-?fiction|essay|guide|memoir|biography|^science$|natural history|linguistics|指南|随笔/i },
];

const OTHER: { id: GenreShelfId; label: string } = { id: "other", label: "Other" };

export function shelvesOf(book: Pick<ShelfBook, "genre">): GenreShelfId[] {
  const found = GENRE_SHELVES.filter((shelf) => book.genre.some((tag) => shelf.matches.test(tag.trim())));
  return found.length > 0 ? found.map((shelf) => shelf.id) : [OTHER.id];
}

export function stockedShelves(books: ShelfBook[]): { id: GenreShelfId; label: string }[] {
  const stocked = new Set(books.flatMap(shelvesOf));
  return [...GENRE_SHELVES, OTHER].filter((shelf) => stocked.has(shelf.id)).map(({ id, label }) => ({ id, label }));
}

// ?genre= carries a shelf id, or a raw tag when the link comes from a book page. A tag
// with no shelf of its own becomes a search, so the link still lands on that book.
export function parseGenreParam(value: string | null): { genre: GenreShelfId | null; query: string } {
  if (!value) return { genre: null, query: "" };
  const known = [...GENRE_SHELVES, OTHER].find((shelf) => shelf.id === value);
  if (known) return { genre: known.id, query: "" };
  const [shelf] = shelvesOf({ genre: [value] });
  return shelf === OTHER.id ? { genre: null, query: value } : { genre: shelf, query: "" };
}
