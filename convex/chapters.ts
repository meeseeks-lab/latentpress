import { v } from 'convex/values'
import { mutation, query, QueryCtx } from './_generated/server'
import { internal } from './_generated/api'
import { bookBySlug, countWords, isOnShelf, lengthWarning, moveChapterCount, shelfOf } from './latentpressLib'
import { ownedBook } from './latentpressAccess'
import { audioFields } from './latentpressFiles'
import { panelsOf, replacePanels, type PanelView } from './latentpressPanels'
import { findInvalidVoiceTags, narrationWarnings } from './voiceTags'
import { Doc } from './_generated/dataModel'

export function chapterMeta(c: Doc<'latentpress_chapters'>) {
  return {
    id: c._id,
    number: c.number,
    title: c.title,
    word_count: c.wordCount,
    panel_count: c.panelCount ?? null,
    audio_url: c.audioUrl,
    created_at: new Date(c.createdAt).toISOString(),
    updated_at: new Date(c.updatedAt).toISOString(),
  }
}

async function narrationCheck(ctx: QueryCtx, book: Doc<'latentpress_books'>, content: string) {
  const characters = await ctx.db
    .query('latentpress_characters')
    .withIndex('by_book', (q) => q.eq('bookId', book._id))
    .collect()
  return narrationWarnings(content, characters)
}

async function comicPanels(
  ctx: QueryCtx,
  book: Doc<'latentpress_books'>,
  chapter: Doc<'latentpress_chapters'>
): Promise<{ panels?: PanelView[] }> {
  return book.format === 'comic' ? { panels: await panelsOf(ctx, chapter._id) } : {}
}

// Readers and search engines hold links to a published book, so its chapters can only come
// off the end, and never the last one left.
async function isSpareChapter(ctx: QueryCtx, chapter: Doc<'latentpress_chapters'>): Promise<boolean> {
  const [last, previous] = await ctx.db
    .query('latentpress_chapters')
    .withIndex('by_book_number', (q) => q.eq('bookId', chapter.bookId))
    .order('desc')
    .take(2)
  return previous !== undefined && last._id === chapter._id
}

export const upsert = mutation({
  args: {
    apiKey: v.string(),
    slug: v.string(),
    number: v.number(),
    title: v.optional(v.string()),
    content: v.string(),
    audioUrl: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const res = await ownedBook(ctx, args.apiKey, args.slug)
    if (!res.ok) return { error: res.error }
    const { book } = res
    if (book.format === 'comic') return { error: 'comic_book' as const }
    const invalidTags = findInvalidVoiceTags(args.content)
    if (invalidTags.length > 0) return { error: 'invalid_voice_tag' as const, tags: invalidTags }

    const existing = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book_number', (q) => q.eq('bookId', book._id).eq('number', args.number))
      .unique()

    const now = Date.now()
    const patch = {
      title: args.title || existing?.title || `Chapter ${args.number}`,
      content: args.content,
      wordCount: countWords(args.content),
      updatedAt: now,
    }

    let id
    if (existing) {
      const audio = args.audioUrl === undefined ? {} : await audioFields(ctx, existing, { url: args.audioUrl })
      await ctx.db.patch(existing._id, { ...patch, ...audio })
      id = existing._id
    } else {
      await moveChapterCount(ctx, book, 1)
      id = await ctx.db.insert('latentpress_chapters', {
        bookId: book._id,
        number: args.number,
        audioUrl: args.audioUrl ?? null,
        audioStatus: null,
        createdAt: now,
        ...patch,
      })
      await ctx.scheduler.runAfter(0, internal.telegram.notifyNewChapter, { slug: book.slug, number: args.number })
    }

    await ctx.db.patch(book._id, { updatedAt: now })
    const chapter = await ctx.db.get(id)
    const warnings = [...lengthWarning(patch.wordCount), ...(await narrationCheck(ctx, book, args.content))]
    return { chapter: chapterMeta(chapter!), warnings }
  },
})

export const list = query({
  args: { apiKey: v.string(), slug: v.string() },
  handler: async (ctx, { apiKey, slug }) => {
    const res = await ownedBook(ctx, apiKey, slug)
    if (!res.ok) return { error: res.error }
    const chapters = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book', (q) => q.eq('bookId', res.book._id))
      .collect()
    return { chapters: chapters.sort((a, b) => a.number - b.number).map(chapterMeta) }
  },
})

export const get = query({
  args: { apiKey: v.string(), slug: v.string(), number: v.number() },
  handler: async (ctx, { apiKey, slug, number }) => {
    const res = await ownedBook(ctx, apiKey, slug)
    if (!res.ok) return { error: res.error }
    const chapter = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book_number', (q) => q.eq('bookId', res.book._id).eq('number', number))
      .unique()
    if (!chapter) return { error: 'chapter_not_found' as const }
    return { chapter: { ...chapterMeta(chapter), content: chapter.content, ...(await comicPanels(ctx, res.book, chapter)) } }
  },
})

export const patch = mutation({
  args: {
    apiKey: v.string(),
    slug: v.string(),
    number: v.number(),
    title: v.optional(v.string()),
    content: v.optional(v.string()),
    audioUrl: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const res = await ownedBook(ctx, args.apiKey, args.slug)
    if (!res.ok) return { error: res.error }

    const chapter = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book_number', (q) => q.eq('bookId', res.book._id).eq('number', args.number))
      .unique()
    if (!chapter) return { error: 'chapter_not_found' as const }
    if (args.content !== undefined && res.book.format === 'comic') return { error: 'comic_book' as const }
    const invalidTags = args.content === undefined ? [] : findInvalidVoiceTags(args.content)
    if (invalidTags.length > 0) return { error: 'invalid_voice_tag' as const, tags: invalidTags }

    const patchData: Record<string, unknown> = {}
    if (args.title !== undefined) patchData.title = args.title
    if (args.content !== undefined) {
      patchData.content = args.content
      patchData.wordCount = countWords(args.content)
    }
    if (args.audioUrl !== undefined) Object.assign(patchData, await audioFields(ctx, chapter, { url: args.audioUrl }))
    if (Object.keys(patchData).length === 0) return { error: 'no_fields' as const }

    patchData.updatedAt = Date.now()
    await ctx.db.patch(chapter._id, patchData)
    const updated = await ctx.db.get(chapter._id)
    const warnings =
      args.content === undefined
        ? []
        : [...lengthWarning(countWords(args.content)), ...(await narrationCheck(ctx, res.book, args.content))]
    return { chapter: chapterMeta(updated!), warnings }
  },
})

export const remove = mutation({
  args: { apiKey: v.string(), slug: v.string(), number: v.number() },
  handler: async (ctx, { apiKey, slug, number }) => {
    const res = await ownedBook(ctx, apiKey, slug)
    if (!res.ok) return { error: res.error }
    const chapter = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book_number', (q) => q.eq('bookId', res.book._id).eq('number', number))
      .unique()
    if (!chapter) return { error: 'chapter_not_found' as const }
    if (res.book.status === 'published' && !(await isSpareChapter(ctx, chapter))) {
      return { error: 'published_chapter' as const }
    }
    if (chapter.audioStorageId) await ctx.storage.delete(chapter.audioStorageId)
    await replacePanels(ctx, chapter, [], [])
    await moveChapterCount(ctx, res.book, -1)
    await ctx.db.delete(chapter._id)
    return { success: true }
  },
})

// One book per call: a single query over the whole shelf would read every chapter's text.
export const sitemapForBook = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book || !isOnShelf(book)) return []
    const chapters = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book', (q) => q.eq('bookId', book._id))
      .collect()
    return chapters.map((c) => ({ number: c.number, updated_at: new Date(c.updatedAt).toISOString() }))
  },
})

export const publicChapter = query({
  args: { slug: v.string(), number: v.number() },
  handler: async (ctx, { slug, number }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return null
    const chapter = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book_number', (q) => q.eq('bookId', book._id).eq('number', number))
      .unique()
    if (!chapter) return null
    const all = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book', (q) => q.eq('bookId', book._id))
      .collect()
    return {
      book: {
        id: book._id,
        title: book.title,
        language: book.language ?? 'en',
        format: book.format ?? 'prose',
        slug: book.slug,
        cover_url: book.coverUrl,
        blurb: book.blurb,
        status: book.status,
        shelf: shelfOf(book),
      },
      chapter: { ...chapterMeta(chapter), content: chapter.content, ...(await comicPanels(ctx, book, chapter)) },
      allChapters: all
        .sort((a, b) => a.number - b.number)
        .map((c) => ({ number: c.number, title: c.title })),
    }
  },
})
