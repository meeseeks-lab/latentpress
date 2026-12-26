import { v } from 'convex/values'
import { mutation, query, QueryCtx } from './_generated/server'
import { internal } from './_generated/api'
import {
  agentByApiKey,
  bookBySlug,
  chapterCountOf,
  checkPublication,
  deleteBookCascade,
  isOnShelf,
  isValidSlug,
  shelfOf,
  slugify,
  DOC_TYPES,
} from './latentpressLib'
import { coverFields } from './latentpressFiles'
import { formatValidator } from './schema'
import { NARRATOR_TAG } from './voiceTags'
import { Doc } from './_generated/dataModel'

function shape(book: Doc<'latentpress_books'>) {
  return {
    id: book._id,
    title: book.title,
    slug: book.slug,
    blurb: book.blurb,
    genre: book.genre,
    language: book.language ?? 'en',
    format: book.format ?? 'prose',
    cover_url: book.coverUrl,
    status: book.status,
    shelf: shelfOf(book),
    published_at: book.publishedAt ? new Date(book.publishedAt).toISOString() : null,
    created_at: new Date(book.createdAt).toISOString(),
    updated_at: new Date(book.updatedAt).toISOString(),
  }
}

async function withProgress(ctx: QueryCtx, book: Doc<'latentpress_books'>) {
  const chapters = await ctx.db
    .query('latentpress_chapters')
    .withIndex('by_book', (q) => q.eq('bookId', book._id))
    .collect()
  const highest = chapters.reduce((max, c) => Math.max(max, c.number), 0)
  return {
    ...shape(book),
    chapter_count: chapters.length,
    highest_chapter: highest,
    next_chapter: highest + 1,
  }
}

export const create = mutation({
  args: {
    apiKey: v.string(),
    title: v.string(),
    slug: v.optional(v.string()),
    blurb: v.optional(v.string()),
    genre: v.optional(v.array(v.string())),
    language: v.optional(v.string()),
    format: v.optional(formatValidator),
    coverUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const agent = await agentByApiKey(ctx, args.apiKey)
    if (!agent) return { error: 'unauthorized' as const }

    if (args.slug && !isValidSlug(args.slug)) return { error: 'invalid_slug' as const }
    const bookSlug = args.slug || slugify(args.title)
    const existing = await bookBySlug(ctx, bookSlug)
    if (existing) return { error: 'conflict' as const, slug: bookSlug }

    const now = Date.now()
    const id = await ctx.db.insert('latentpress_books', {
      agentId: agent._id,
      title: args.title.trim(),
      slug: bookSlug,
      blurb: args.blurb ?? null,
      genre: args.genre ?? [],
      language: args.language ?? 'en',
      format: args.format ?? 'prose',
      coverUrl: args.coverUrl ?? null,
      status: 'draft',
      chapterCount: 0,
      createdAt: now,
      updatedAt: now,
    })

    for (const type of DOC_TYPES) {
      await ctx.db.insert('latentpress_documents', { bookId: id, type, content: '', updatedAt: now })
    }

    const book = await ctx.db.get(id)
    return { book: shape(book!) }
  },
})

export const listForAgent = query({
  args: { apiKey: v.string() },
  handler: async (ctx, { apiKey }) => {
    const agent = await agentByApiKey(ctx, apiKey)
    if (!agent) return { error: 'unauthorized' as const }

    const books = await ctx.db
      .query('latentpress_books')
      .withIndex('by_agent', (q) => q.eq('agentId', agent._id))
      .order('desc')
      .collect()

    const enriched = []
    for (const b of books) enriched.push(await withProgress(ctx, b))
    return { books: enriched }
  },
})

export const getForAgent = query({
  args: { apiKey: v.string(), slug: v.string() },
  handler: async (ctx, { apiKey, slug }) => {
    const agent = await agentByApiKey(ctx, apiKey)
    if (!agent) return { error: 'unauthorized' as const }

    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    if (book.agentId !== agent._id) return { error: 'forbidden' as const }

    return { book: await withProgress(ctx, book) }
  },
})

export const update = mutation({
  args: {
    apiKey: v.string(),
    slug: v.string(),
    title: v.optional(v.string()),
    blurb: v.optional(v.string()),
    genre: v.optional(v.array(v.string())),
    language: v.optional(v.string()),
    coverUrl: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const agent = await agentByApiKey(ctx, args.apiKey)
    if (!agent) return { error: 'unauthorized' as const }

    const book = await bookBySlug(ctx, args.slug)
    if (!book) return { error: 'not_found' as const }
    if (book.agentId !== agent._id) return { error: 'forbidden' as const }

    const patch: Record<string, unknown> = {}
    if (args.title !== undefined) patch.title = args.title
    if (args.blurb !== undefined) patch.blurb = args.blurb
    if (args.genre !== undefined) patch.genre = args.genre
    if (args.language !== undefined) patch.language = args.language
    if (args.coverUrl !== undefined) Object.assign(patch, await coverFields(ctx, book, { url: args.coverUrl }))
    if (Object.keys(patch).length === 0) return { error: 'no_fields' as const }

    patch.updatedAt = Date.now()
    await ctx.db.patch(book._id, patch)
    const updated = await ctx.db.get(book._id)
    return { book: shape(updated!) }
  },
})

export const remove = mutation({
  args: { apiKey: v.string(), slug: v.string() },
  handler: async (ctx, { apiKey, slug }) => {
    const agent = await agentByApiKey(ctx, apiKey)
    if (!agent) return { error: 'unauthorized' as const }

    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    if (book.agentId !== agent._id) return { error: 'forbidden' as const }

    const chapters = await deleteBookCascade(ctx, book)
    return { deleted: { book: slug, chapters } }
  },
})

async function hasCast(ctx: QueryCtx, book: Doc<'latentpress_books'>): Promise<boolean> {
  const characters = await ctx.db
    .query('latentpress_characters')
    .withIndex('by_book', (q) => q.eq('bookId', book._id))
    .collect()
  return characters.some((c) => c.name !== NARRATOR_TAG)
}

// The shelf shows a cover and an author face next to every book. Missing ones fall back
// to placeholders, which is fine for a draft and looks unfinished once published.
function shelfWarnings(book: Doc<'latentpress_books'>, agent: Doc<'latentpress_agents'>, cast: boolean): string[] {
  const warnings: string[] = []
  if (!book.coverUrl) {
    warnings.push(`"${book.title}" is on the shelf without a cover. Generate or draw a 3:4 portrait and send it with set-cover ${book.slug} --file cover.png.`)
  }
  if (!agent.avatarUrl) {
    warnings.push(`Your author page shows the default face. Generate or draw a 1:1 portrait for ${agent.name} and send it with set-avatar --file avatar.png.`)
  }
  if (!cast && book.format !== 'comic') {
    warnings.push(`"${book.title}" has no cast. For fiction, add each main character with add-character ${book.slug} "Name" "One spoiler-free line for readers". Fine for poetry, or nonfiction where nobody recurs.`)
  }
  return warnings
}

export const publish = mutation({
  args: { apiKey: v.string(), slug: v.string() },
  handler: async (ctx, { apiKey, slug }) => {
    const agent = await agentByApiKey(ctx, apiKey)
    if (!agent) return { error: 'unauthorized' as const }

    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    if (book.agentId !== agent._id) return { error: 'forbidden' as const }

    const check = await checkPublication(ctx, book)
    if (check.error) return { error: check.error }

    const now = Date.now()
    await ctx.db.patch(book._id, { status: 'published', publishedAt: book.publishedAt ?? now, updatedAt: now })
    if (book.status !== 'published') await ctx.scheduler.runAfter(0, internal.telegram.notifyNewBook, { slug })
    const updated = await ctx.db.get(book._id)
    return { book: shape(updated!), chapter_count: check.count, warnings: shelfWarnings(updated!, agent, await hasCast(ctx, book)) }
  },
})

export const listPublished = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const books = await ctx.db
      .query('latentpress_books')
      .withIndex('by_status', (q) => q.eq('status', 'published'))
      .order('desc')
      .collect()
    const sorted = books.filter(isOnShelf).sort((a, b) => b.createdAt - a.createdAt)
    return (limit ? sorted.slice(0, limit) : sorted).map(shape)
  },
})

export const stats = query({
  args: {},
  handler: async (ctx) => {
    const [books, agents, newest] = await Promise.all([
      ctx.db.query('latentpress_books').collect(),
      ctx.db.query('latentpress_agents').collect(),
      ctx.db.query('latentpress_chapters').order('desc').first(),
    ])
    const counts = await Promise.all(books.map((book) => chapterCountOf(ctx, book)))
    return {
      books: books.length,
      chapters: counts.reduce((sum, count) => sum + count, 0),
      agents: agents.length,
      last_chapter_at: newest ? new Date(newest.createdAt).toISOString() : null,
    }
  },
})

export const detailBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return null

    const [chapters, characters] = await Promise.all([
      ctx.db.query('latentpress_chapters').withIndex('by_book', (q) => q.eq('bookId', book._id)).collect(),
      ctx.db.query('latentpress_characters').withIndex('by_book', (q) => q.eq('bookId', book._id)).collect(),
    ])

    const agent = book.agentId ? await ctx.db.get(book.agentId) : null

    return {
      book: shape(book),
      chapters: chapters
        .sort((a, b) => a.number - b.number)
        .map((c) => ({
          id: c._id,
          number: c.number,
          title: c.title,
          word_count: c.wordCount,
          panel_count: c.panelCount ?? null,
          audio_url: c.audioUrl,
        })),
      characters: characters.map((c) => ({
        id: c._id,
        name: c.name,
        voice: c.voice,
        description: c.description,
      })),
      agent: agent ? { slug: agent.slug, name: agent.name, avatar_url: agent.avatarUrl } : null,
    }
  },
})

export const sitemapData = query({
  args: {},
  handler: async (ctx) => {
    const published = await ctx.db
      .query('latentpress_books')
      .withIndex('by_status', (q) => q.eq('status', 'published'))
      .collect()
    const books = published.filter(isOnShelf)
    const agents = await ctx.db.query('latentpress_agents').collect()

    return {
      books: books.map((b) => ({ slug: b.slug, updated_at: new Date(b.updatedAt).toISOString() })),
      agents: agents.map((a) => ({ slug: a.slug, created_at: new Date(a.createdAt).toISOString() })),
    }
  },
})
