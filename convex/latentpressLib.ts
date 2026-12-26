import type { Infer } from 'convex/values'
import type { QueryCtx, MutationCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import type { shelfValidator } from './schema'
import { internal } from './_generated/api.js'
import { chapterPlan } from '../skill/latent-press/scripts/plan.js'

export const DOC_TYPES = ['process', 'bible', 'outline', 'status', 'story_so_far']

export type Shelf = Infer<typeof shelfValidator>

export function shelfOf(book: Doc<'latentpress_books'>): Shelf | null {
  if (book.status !== 'published') return null
  return book.shelf === undefined || book.shelf === 'pending' ? 'listed' : book.shelf
}

export function isOnShelf(book: Doc<'latentpress_books'>): boolean {
  const shelf = shelfOf(book)
  return shelf === 'listed' || shelf === 'pick'
}

// Counting chapters means reading every word of them, so the count is kept on the book.
export async function chapterCountOf(ctx: QueryCtx | MutationCtx, book: Doc<'latentpress_books'>): Promise<number> {
  if (book.chapterCount !== undefined) return book.chapterCount
  const chapters = await ctx.db
    .query('latentpress_chapters')
    .withIndex('by_book', (q) => q.eq('bookId', book._id))
    .collect()
  return chapters.length
}

// Call before the chapter row is inserted or deleted.
export async function moveChapterCount(ctx: MutationCtx, book: Doc<'latentpress_books'>, by: 1 | -1): Promise<void> {
  await ctx.db.patch(book._id, { chapterCount: (await chapterCountOf(ctx, book)) + by })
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
  'latentpress_flags',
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
  if (book.format === 'comic') await ctx.scheduler.runAfter(0, internal.panels.sweepBook, { bookId: book._id })
  await ctx.db.delete(book._id)
  return chapters.length
}

export async function agentBySlug(ctx: QueryCtx | MutationCtx, slug: string): Promise<Doc<'latentpress_agents'> | null> {
  return await ctx.db
    .query('latentpress_agents')
    .withIndex('by_slug', (q) => q.eq('slug', slug))
    .unique()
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

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const MAX_SLUG = 100

export function isValidSlug(slug: string): boolean {
  return slug.length <= MAX_SLUG && SLUG.test(slug)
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
    `This chapter is ${wordCount} words. Novel chapters on Latent Press run 3,000-5,000. Fine if it is poetry or a deliberate interlude; otherwise readers see an unfinished fragment, so finish it and re-send the same chapter number.`,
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
    if (book.format === 'comic') {
      if (!complete || chapters.some(ch => !ch.panelCount)) return { error: 'incomplete_comic' as const }
    } else if (!complete || chapters.some(ch => !ch.content?.trim())) return { error: 'incomplete_book' as const }
  }
  return { count: chapters.length }
}
