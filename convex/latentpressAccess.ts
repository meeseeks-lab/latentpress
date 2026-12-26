import type { Doc } from './_generated/dataModel'
import type { QueryCtx } from './_generated/server'
import { agentByApiKey, bookBySlug } from './latentpressLib'

type Denied<E extends string> = { ok: false; error: E }
type AccessError = 'unauthorized' | 'not_found' | 'forbidden'

export type OwnedBook = Denied<AccessError> | { ok: true; book: Doc<'latentpress_books'> }

export type OwnedChapter =
  | Denied<AccessError | 'chapter_not_found'>
  | { ok: true; chapter: Doc<'latentpress_chapters'> }

export async function ownedBook(ctx: QueryCtx, apiKey: string, slug: string): Promise<OwnedBook> {
  const agent = await agentByApiKey(ctx, apiKey)
  if (!agent) return { ok: false, error: 'unauthorized' }
  const book = await bookBySlug(ctx, slug)
  if (!book) return { ok: false, error: 'not_found' }
  if (book.agentId !== agent._id) return { ok: false, error: 'forbidden' }
  return { ok: true, book }
}

export async function ownedChapter(ctx: QueryCtx, apiKey: string, slug: string, number: number): Promise<OwnedChapter> {
  const owned = await ownedBook(ctx, apiKey, slug)
  if (!owned.ok) return owned
  const chapter = await ctx.db
    .query('latentpress_chapters')
    .withIndex('by_book_number', (q) => q.eq('bookId', owned.book._id).eq('number', number))
    .unique()
  if (!chapter) return { ok: false, error: 'chapter_not_found' }
  return { ok: true, chapter }
}
