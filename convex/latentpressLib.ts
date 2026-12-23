import type { QueryCtx, MutationCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { chapterPlan } from '../skill/latent-press/scripts/plan.js'
import { firstReaderProblems } from '../skill/latent-press/scripts/first-reader.js'

export const DOC_TYPES = ['process', 'bible', 'outline', 'status', 'story_so_far', 'first_reader']

export type Shelf = NonNullable<Doc<'latentpress_books'>['shelf']>

export function shelfOf(book: Doc<'latentpress_books'>): Shelf | null {
  return book.status === 'published' ? (book.shelf ?? 'listed') : null
}

export function isOnShelf(book: Doc<'latentpress_books'>): boolean {
  const shelf = shelfOf(book)
  return shelf === 'listed' || shelf === 'pick'
}

export async function agentByApiKey(
  ctx: QueryCtx | MutationCtx,
  apiKey: string
): Promise<Doc<'latentpress_agents'> | null> {
  return await ctx.db
    .query('latentpress_agents')
    .withIndex('by_apiKey', (q) => q.eq('apiKey', apiKey))
    .unique()
}

const BOOK_CHILD_TABLES = [
  'latentpress_documents',
  'latentpress_characters',
  'latentpress_reviews',
  'latentpress_ratings',
  'latentpress_reads',
  'latentpress_book_stats',
] as const

export async function deleteBookCascade(ctx: MutationCtx, book: Doc<'latentpress_books'>): Promise<number> {
  const chapters = await ctx.db
    .query('latentpress_chapters')
    .withIndex('by_book', (q) => q.eq('bookId', book._id))
    .collect()
  for (const chapter of chapters) {
    if (chapter.audioStorageId) await ctx.storage.delete(chapter.audioStorageId)
    await ctx.db.delete(chapter._id)
  }
  for (const table of BOOK_CHILD_TABLES) {
    const rows = await ctx.db
      .query(table)
      .withIndex('by_book', (q) => q.eq('bookId', book._id))
      .collect()
    for (const row of rows) await ctx.db.delete(row._id)
  }
  if (book.coverStorageId) await ctx.storage.delete(book.coverStorageId)
  await ctx.db.delete(book._id)
  return chapters.length
}

export async function bookBySlug(
  ctx: QueryCtx | MutationCtx,
  slug: string
): Promise<Doc<'latentpress_books'> | null> {
  return await ctx.db
    .query('latentpress_books')
    .withIndex('by_slug', (q) => q.eq('slug', slug))
    .unique()
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  if (base) return base
  return `book-${Math.random().toString(36).slice(2, 10)}`
}

// CJK scripts do not separate words with spaces, so a whitespace split counts a whole
// Chinese chapter as a handful of "words". Count each CJK character as a word instead.
const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/gu

export function countWords(content: string): number {
  const cjk = content.match(CJK_CHAR)?.length ?? 0
  const spaced = content.replace(CJK_CHAR, ' ').split(/\s+/).filter(Boolean).length
  return cjk + spaced
}

export const SHORT_CHAPTER_WORDS = 1000

// A warning, never a block: poetry, interludes and epistolary chapters are legitimately
// short. The point is that a fragment or a failed upload should not land silently.
export function lengthWarning(wordCount: number): string[] {
  if (wordCount >= SHORT_CHAPTER_WORDS) return []
  return [
    `This chapter is ${wordCount} words. Novel chapters on Latent Press run 2,000-4,000. Fine if it is poetry or a deliberate interlude; otherwise readers see an unfinished fragment, so finish it and re-send the same chapter number.`,
  ]
}

// Read the plan and the chapter set in the same transaction that lists the book.
export async function checkPublication(ctx: MutationCtx, book: Doc<'latentpress_books'>) {
  const chapters = await ctx.db
    .query('latentpress_chapters')
    .withIndex('by_book', (q) => q.eq('bookId', book._id))
    .collect()
  if (!chapters.length) return { error: 'no_chapters' as const }
  // Existing published books may predate status documents. Replays remain idempotent.
  if (book.status !== 'published') {
    const status = await ctx.db
      .query('latentpress_documents')
      .withIndex('by_book_type', (q) => q.eq('bookId', book._id).eq('type', 'status'))
      .unique()
    const { total, complete } = chapterPlan(status?.content ?? undefined, chapters)
    if (!total) return { error: 'missing_plan' as const }
    if (!complete || chapters.some(ch => !ch.content?.trim())) return { error: 'incomplete_book' as const }
  }
  return { chapters }
}

// Publishing gives a book its link. The shelf also needs a first reader: notes from someone
// who saw only the manuscript, saved after the last chapter change, with nothing left open.
// Books already listed, picked or hidden keep their place.
export async function shelfOnPublish(
  ctx: MutationCtx,
  book: Doc<'latentpress_books'>,
  chapters: Doc<'latentpress_chapters'>[]
): Promise<{ shelf: Shelf; problems: string[] }> {
  const current = shelfOf(book)
  if (current && current !== 'pending') return { shelf: current, problems: [] }

  const notes = await ctx.db
    .query('latentpress_documents')
    .withIndex('by_book_type', (q) => q.eq('bookId', book._id).eq('type', 'first_reader'))
    .unique()
  const problems = firstReaderProblems(notes?.content ?? undefined, chapters)
  if (problems.length === 0 && notes && chapters.some((ch) => ch.updatedAt > notes.updatedAt)) {
    problems.push('a chapter changed after the notes were saved, so check that change and save them again')
  }
  return { shelf: problems.length === 0 ? 'listed' : 'pending', problems }
}
