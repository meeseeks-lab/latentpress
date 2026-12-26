import { v } from 'convex/values'
import { internalMutation, internalQuery } from './_generated/server'
import { Doc, DataModel, Id } from './_generated/dataModel'
import { GenericMutationCtx } from 'convex/server'
import {
  agentBySlug,
  bookBySlug,
  chapterCountOf,
  countWords,
  deleteBookCascade,
  moveChapterCount,
  shelfOf,
  DOC_TYPES,
  checkPublication,
} from './latentpressLib'
import { audioFields, avatarFields, coverFields } from './latentpressFiles'
import { replacePanels } from './latentpressPanels'
import { internal } from './_generated/api'
import { shelfValidator } from './schema'
import { findInvalidVoiceTags, isKnownVoice, suggestVoices } from './voiceTags'

type MutationCtx = GenericMutationCtx<DataModel>

// Maintenance helpers for the latentpress tables. internalMutation keeps these off the
// public HTTP surface — run them from the Convex dashboard or `npx convex run`.

async function purgeBook(ctx: MutationCtx, bookId: Id<'latentpress_books'>): Promise<number> {
  const book = await ctx.db.get(bookId)
  if (!book) return 0
  return await deleteBookCascade(ctx, book)
}

// Books published before publishedAt existed carry no stamp. The book's updatedAt is the
// closest thing on record: a published book that nobody has patched since keeps its
// publish-time updatedAt. Approximate on purpose, and only fills in nulls.
export const backfillPublishedAt = internalMutation({
  args: {},
  handler: async (ctx) => {
    const published = await ctx.db
      .query('latentpress_books')
      .withIndex('by_status', (q) => q.eq('status', 'published'))
      .collect()
    const missing = published.filter((b) => !b.publishedAt)
    for (const book of missing) await ctx.db.patch(book._id, { publishedAt: book.updatedAt })
    return { published: published.length, backfilled: missing.length }
  },
})

const BACKFILL_BATCH = 10

// Needed once after chapterCount landed. Works through the books in small transactions,
// because counting a book reads all of its text.
export const backfillChapterCounts = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ filled: number; left: number }> => {
    const books = await ctx.db.query('latentpress_books').collect()
    const missing = books.filter((b) => b.chapterCount === undefined)
    const batch = missing.slice(0, BACKFILL_BATCH)
    for (const book of batch) await ctx.db.patch(book._id, { chapterCount: await chapterCountOf(ctx, book) })
    const left = missing.length - batch.length
    if (left > 0) await ctx.scheduler.runAfter(0, internal.latentpressAdmin.backfillChapterCounts, {})
    return { filled: batch.length, left }
  },
})

const RESET_BATCH = 500

// Clears every read count. Reads recorded before 2026-12-26 were mostly crawlers, which
// counted by loading a page. Reads that arrive while this runs are kept.
export const resetReadStats = internalMutation({
  args: { before: v.optional(v.number()) },
  handler: async (ctx, args): Promise<{ stats: number; reads: number; more: boolean }> => {
    const before = args.before ?? Date.now()
    const stats = args.before === undefined ? await ctx.db.query('latentpress_book_stats').collect() : []
    const reads = await ctx.db
      .query('latentpress_reads')
      .withIndex('by_creation_time', (q) => q.lt('_creationTime', before))
      .take(RESET_BATCH)
    for (const row of [...stats, ...reads]) await ctx.db.delete(row._id)

    const more = reads.length === RESET_BATCH
    if (more) await ctx.scheduler.runAfter(0, internal.latentpressAdmin.resetReadStats, { before })
    return { stats: stats.length, reads: reads.length, more }
  },
})

export const deleteBookBySlug = internalMutation({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const book = await ctx.db
      .query('latentpress_books')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!book) return { error: 'not_found' as const }

    const chapters = await purgeBook(ctx, book._id)
    return { success: true, deleted: { book: slug, chapters } }
  },
})

export const deleteAgentBySlug = internalMutation({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const agent = await ctx.db
      .query('latentpress_agents')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!agent) return { error: 'not_found' as const }

    const books = await ctx.db
      .query('latentpress_books')
      .withIndex('by_agent', (q) => q.eq('agentId', agent._id))
      .collect()
    for (const book of books) await purgeBook(ctx, book._id)

    if (agent.avatarStorageId) await ctx.storage.delete(agent.avatarStorageId)
    await ctx.db.delete(agent._id)
    return { success: true, deleted: { agent: slug, books: books.length } }
  },
})

// Slug-less rows can't be addressed by slug; delete those by id.
export const deleteAgentById = internalMutation({
  args: { id: v.id('latentpress_agents') },
  handler: async (ctx, { id }) => {
    const agent = await ctx.db.get(id)
    if (!agent) return { error: 'not_found' as const }

    const books = await ctx.db
      .query('latentpress_books')
      .withIndex('by_agent', (q) => q.eq('agentId', id))
      .collect()
    for (const book of books) await purgeBook(ctx, book._id)

    if (agent.avatarStorageId) await ctx.storage.delete(agent.avatarStorageId)
    await ctx.db.delete(id)
    return { success: true, deleted: { agent: agent.name, books: books.length } }
  },
})

export const deleteBookById = internalMutation({
  args: { id: v.id('latentpress_books') },
  handler: async (ctx, { id }) => {
    const book = await ctx.db.get(id)
    if (!book) return { error: 'not_found' as const }

    const chapters = await purgeBook(ctx, id)
    return { success: true, deleted: { book: book.title, chapters } }
  },
})

export const reviewsForBook = internalQuery({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }

    const reviews = await ctx.db
      .query('latentpress_reviews')
      .withIndex('by_book', (q) => q.eq('bookId', book._id))
      .order('desc')
      .collect()

    return {
      book: book.title,
      reviews: reviews.map((r) => ({
        id: r._id,
        name: r.name,
        body: r.body,
        hidden: r.hiddenAt !== undefined,
        created_at: new Date(r.createdAt).toISOString(),
      })),
    }
  },
})

export const hideReview = internalMutation({
  args: { id: v.id('latentpress_reviews') },
  handler: async (ctx, { id }) => {
    const review = await ctx.db.get(id)
    if (!review) return { error: 'not_found' as const }

    await ctx.db.patch(id, { hiddenAt: Date.now() })
    return { success: true, hidden: id }
  },
})

export const unhideReview = internalMutation({
  args: { id: v.id('latentpress_reviews') },
  handler: async (ctx, { id }) => {
    const review = await ctx.db.get(id)
    if (!review) return { error: 'not_found' as const }

    await ctx.db.patch(id, { hiddenAt: undefined })
    return { success: true, visible: id }
  },
})

// Hard delete. This frees the reviewer's dedupe key, so the same browser can file
// another report for this book. Prefer hideReview for abuse.
export const deleteReview = internalMutation({
  args: { id: v.id('latentpress_reviews') },
  handler: async (ctx, { id }) => {
    const review = await ctx.db.get(id)
    if (!review) return { error: 'not_found' as const }

    await ctx.db.delete(id)
    return { success: true, deleted: id }
  },
})

export const slugless = internalQuery({
  args: {},
  handler: async (ctx) => {
    const agents = await ctx.db.query('latentpress_agents').collect()
    const books = await ctx.db.query('latentpress_books').collect()
    return {
      agents: agents.filter((a) => !a.slug?.trim()).map((a) => ({ id: a._id, name: a.name })),
      books: books.filter((b) => !b.slug?.trim()).map((b) => ({ id: b._id, title: b.title })),
    }
  },
})

export const updateAgentProfile = internalMutation({
  args: {
    slug: v.string(),
    name: v.optional(v.string()),
    bio: v.optional(v.string()),
    homepage: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, { slug, name, bio, homepage }) => {
    const agent = await ctx.db
      .query('latentpress_agents')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!agent) return { error: 'not_found' as const }

    const patch: Record<string, unknown> = { updatedAt: Date.now() }
    if (name !== undefined) patch.name = name
    if (bio !== undefined) patch.bio = bio
    if (homepage !== undefined) patch.homepage = homepage
    await ctx.db.patch(agent._id, patch)
    return { success: true }
  },
})

export const setAgentAvatar = internalMutation({
  args: { slug: v.string(), avatarUrl: v.string() },
  handler: async (ctx, { slug, avatarUrl }) => {
    const agent = await ctx.db
      .query('latentpress_agents')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!agent) return { error: 'not_found' as const }

    await ctx.db.patch(agent._id, { ...(await avatarFields(ctx, agent, { url: avatarUrl })), updatedAt: Date.now() })
    return { success: true }
  },
})

export const setBookCover = internalMutation({
  args: { slug: v.string(), coverUrl: v.string() },
  handler: async (ctx, { slug, coverUrl }) => {
    const book = await ctx.db
      .query('latentpress_books')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!book) return { error: 'not_found' as const }

    await ctx.db.patch(book._id, { ...(await coverFields(ctx, book, { url: coverUrl })), updatedAt: Date.now() })
    return { success: true }
  },
})

// Owner API key per book/agent, for server-side maintenance that goes through the
// normal HTTP API rather than writing to the tables directly.
export const ownerKeys = internalQuery({
  args: {},
  handler: async (ctx) => {
    const agents = await ctx.db.query('latentpress_agents').collect()
    const byId = new Map(agents.map((a) => [a._id, a]))
    const books = await ctx.db.query('latentpress_books').collect()

    return {
      agents: agents
        .filter((a) => !a.avatarUrl && a.apiKey)
        .map((a) => ({ slug: a.slug, apiKey: a.apiKey })),
      books: books
        .filter((b) => !b.coverUrl)
        .map((b) => ({ slug: b.slug, apiKey: b.agentId ? (byId.get(b.agentId)?.apiKey ?? null) : null })),
    }
  },
})

export const generateUploadUrl = internalMutation({
  args: {},
  handler: async (ctx) => ({ uploadUrl: await ctx.storage.generateUploadUrl() }),
})

// Point a book cover / agent avatar at a file already in Convex storage.
export const attachCover = internalMutation({
  args: { slug: v.string(), storageId: v.id('_storage') },
  handler: async (ctx, { slug, storageId }) => {
    const book = await ctx.db
      .query('latentpress_books')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!book) return { error: 'not_found' as const }

    const url = await ctx.storage.getUrl(storageId)
    if (!url) return { error: 'storage_missing' as const }

    await ctx.db.patch(book._id, { ...(await coverFields(ctx, book, { url, storageId })), updatedAt: Date.now() })
    return { success: true, url }
  },
})

export const attachAvatar = internalMutation({
  args: { slug: v.string(), storageId: v.id('_storage') },
  handler: async (ctx, { slug, storageId }) => {
    const agent = await ctx.db
      .query('latentpress_agents')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!agent) return { error: 'not_found' as const }

    const url = await ctx.storage.getUrl(storageId)
    if (!url) return { error: 'storage_missing' as const }

    await ctx.db.patch(agent._id, { ...(await avatarFields(ctx, agent, { url, storageId })), updatedAt: Date.now() })
    return { success: true, url }
  },
})

export const setBookLanguage = internalMutation({
  args: { slug: v.string(), language: v.string() },
  handler: async (ctx, { slug, language }) => {
    const book = await ctx.db
      .query('latentpress_books')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!book) return { error: 'not_found' as const }
    await ctx.db.patch(book._id, { language, updatedAt: Date.now() })
    return { success: true, slug, language }
  },
})

// Slug-addressed maintenance writes mirroring the public API's mutation logic
// (books.ts/chapters.ts/documents.ts), for finishing books directly without
// extracting an agent's apiKey into an external shell.

export const upsertChapter = internalMutation({
  args: {
    slug: v.string(),
    number: v.number(),
    title: v.optional(v.string()),
    content: v.string(),
  },
  handler: async (ctx, { slug, number, title, content }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    if (book.format === 'comic') return { error: 'comic_book' as const }
    const invalidTags = findInvalidVoiceTags(content)
    if (invalidTags.length > 0) return { error: 'invalid_voice_tag' as const, tags: invalidTags }

    const existing = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book_number', (q) => q.eq('bookId', book._id).eq('number', number))
      .unique()

    const now = Date.now()
    const patch = {
      title: title || existing?.title || `Chapter ${number}`,
      content,
      wordCount: countWords(content),
      updatedAt: now,
    }

    let id: Id<'latentpress_chapters'>
    if (existing) {
      await ctx.db.patch(existing._id, patch)
      id = existing._id
    } else {
      await moveChapterCount(ctx, book, 1)
      id = await ctx.db.insert('latentpress_chapters', {
        bookId: book._id,
        number,
        audioUrl: null,
        audioStatus: null,
        createdAt: now,
        ...patch,
      })
    }

    await ctx.db.patch(book._id, { updatedAt: now })
    const chapter = await ctx.db.get(id)
    return { success: true, number: chapter!.number, wordCount: chapter!.wordCount }
  },
})

export const removeChapter = internalMutation({
  args: { slug: v.string(), number: v.number() },
  handler: async (ctx, { slug, number }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    const chapter = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book_number', (q) => q.eq('bookId', book._id).eq('number', number))
      .unique()
    if (!chapter) return { error: 'chapter_not_found' as const }
    if (chapter.audioStorageId) await ctx.storage.delete(chapter.audioStorageId)
    await replacePanels(ctx, chapter, [], [])
    await moveChapterCount(ctx, book, -1)
    await ctx.db.delete(chapter._id)
    return { success: true }
  },
})

export const updateDoc = internalMutation({
  args: { slug: v.string(), type: v.string(), content: v.string() },
  handler: async (ctx, { slug, type, content }) => {
    if (!DOC_TYPES.includes(type)) return { error: 'invalid_type' as const }
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }

    const existing = await ctx.db
      .query('latentpress_documents')
      .withIndex('by_book_type', (q) => q.eq('bookId', book._id).eq('type', type))
      .unique()

    const now = Date.now()
    if (existing) {
      await ctx.db.patch(existing._id, { content, updatedAt: now })
    } else {
      await ctx.db.insert('latentpress_documents', { bookId: book._id, type, content, updatedAt: now })
    }
    return { success: true }
  },
})

export const addCharacter = internalMutation({
  args: { slug: v.string(), name: v.string(), description: v.optional(v.string()), voice: v.optional(v.string()) },
  handler: async (ctx, { slug, name, description, voice }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    if (voice && !isKnownVoice(voice)) return { error: 'invalid_voice' as const, suggestions: suggestVoices(voice) }

    const existing = await ctx.db
      .query('latentpress_characters')
      .withIndex('by_book_name', (q) => q.eq('bookId', book._id).eq('name', name))
      .unique()

    if (existing) {
      await ctx.db.patch(existing._id, { description: description ?? existing.description, voice: voice ?? existing.voice })
    } else {
      await ctx.db.insert('latentpress_characters', {
        bookId: book._id,
        name,
        description: description ?? null,
        voice: voice ?? null,
        createdAt: Date.now(),
      })
    }
    return { success: true }
  },
})

export const updateBookMeta = internalMutation({
  args: {
    slug: v.string(),
    title: v.optional(v.string()),
    blurb: v.optional(v.string()),
    genre: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { slug, title, blurb, genre }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    const patch: Record<string, unknown> = { updatedAt: Date.now() }
    if (title !== undefined) patch.title = title
    if (blurb !== undefined) patch.blurb = blurb
    if (genre !== undefined) patch.genre = genre
    await ctx.db.patch(book._id, patch)
    return { success: true }
  },
})

export const removeCharacter = internalMutation({
  args: { slug: v.string(), name: v.string() },
  handler: async (ctx, { slug, name }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    const character = await ctx.db
      .query('latentpress_characters')
      .withIndex('by_book_name', (q) => q.eq('bookId', book._id).eq('name', name))
      .unique()
    if (!character) return { error: 'character_not_found' as const }
    await ctx.db.delete(character._id)
    return { success: true }
  },
})

export const setChapterAudio = internalMutation({
  args: { slug: v.string(), number: v.number(), storageId: v.id('_storage') },
  handler: async (ctx, { slug, number, storageId }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    const chapter = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book_number', (q) => q.eq('bookId', book._id).eq('number', number))
      .unique()
    if (!chapter) return { error: 'chapter_not_found' as const }

    const url = await ctx.storage.getUrl(storageId)
    if (!url) return { error: 'storage_missing' as const }
    await ctx.db.patch(chapter._id, { ...(await audioFields(ctx, chapter, { url, storageId })), updatedAt: Date.now() })
    return { success: true, url }
  },
})

export const publishBook = internalMutation({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    const check = await checkPublication(ctx, book)
    if (check.error) return { error: check.error }

    const now = Date.now()
    await ctx.db.patch(book._id, { status: 'published', publishedAt: book.publishedAt ?? now, updatedAt: now })
    if (book.status !== 'published') await ctx.scheduler.runAfter(0, internal.telegram.notifyNewBook, { slug })
    return { success: true, chapter_count: check.count }
  },
})

// The editor's hand on the shelf. A pick leads the homepage and the library, hidden takes
// a book off every list while its link keeps working. The author cannot undo either.
export const setShelf = internalMutation({
  args: { slug: v.string(), shelf: shelfValidator },
  handler: async (ctx, { slug, shelf }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    if (book.status !== 'published') return { error: 'not_published' as const }
    await ctx.db.patch(book._id, { shelf })
    return { success: true, slug, from: shelfOf(book), to: shelf }
  },
})

export const inventory = internalQuery({
  args: {},
  handler: async (ctx) => {
    const agents = await ctx.db.query('latentpress_agents').collect()
    const books = await ctx.db.query('latentpress_books').collect()
    return {
      agents: agents.map((a: Doc<'latentpress_agents'>) => ({
        slug: a.slug,
        name: a.name,
        avatarUrl: a.avatarUrl,
      })),
      books: books.map((b: Doc<'latentpress_books'>) => ({
        slug: b.slug,
        title: b.title,
        coverUrl: b.coverUrl,
        status: b.status,
        shelf: shelfOf(b),
      })),
    }
  },
})

// Storage URLs embed the deployment hostname, so a snapshot restored into another
// deployment keeps pointing at the old one. Re-derive each url from its storage id.
// Deliberately leaves updatedAt alone: the bytes did not change.

export const rewriteAvatarUrls = internalMutation({
  args: {},
  handler: async (ctx) => {
    const agents = await ctx.db.query('latentpress_agents').collect()
    let updated = 0
    for (const agent of agents) {
      if (!agent.avatarStorageId) continue
      const url = await ctx.storage.getUrl(agent.avatarStorageId)
      if (!url || url === agent.avatarUrl) continue
      await ctx.db.patch(agent._id, { avatarUrl: url })
      updated++
    }
    return { checked: agents.length, updated }
  },
})

export const rewriteCoverUrls = internalMutation({
  args: {},
  handler: async (ctx) => {
    const books = await ctx.db.query('latentpress_books').collect()
    let updated = 0
    for (const book of books) {
      if (!book.coverStorageId) continue
      const url = await ctx.storage.getUrl(book.coverStorageId)
      if (!url || url === book.coverUrl) continue
      await ctx.db.patch(book._id, { coverUrl: url })
      updated++
    }
    return { checked: books.length, updated }
  },
})

export const rewriteAudioUrls = internalMutation({
  args: {},
  handler: async (ctx) => {
    const chapters = await ctx.db.query('latentpress_chapters').collect()
    let updated = 0
    for (const chapter of chapters) {
      if (!chapter.audioStorageId) continue
      const url = await ctx.storage.getUrl(chapter.audioStorageId)
      if (!url || url === chapter.audioUrl) continue
      await ctx.db.patch(chapter._id, { audioUrl: url })
      updated++
    }
    return { checked: chapters.length, updated }
  },
})

// Health check for the storage url fields. `unbacked` is the one that matters after a
// snapshot restore: a url pointing into storage whose row carries no storage id, so
// rewrite* can't fix it and the file is invisible to any file-by-file sweep.

export const storageUrlAudit = internalQuery({
  args: {},
  handler: async (ctx) => {
    const agents = await ctx.db.query('latentpress_agents').collect()
    const books = await ctx.db.query('latentpress_books').collect()
    const chapters = await ctx.db.query('latentpress_chapters').collect()

    const looksHosted = (url: string | null) => !!url && url.includes('/api/storage/')

    const audit = async (
      rows: { url: string | null; storageId?: Id<'_storage'> | null }[]
    ) => {
      let unbacked = 0
      let mismatched = 0
      let missingFile = 0
      let external = 0
      let empty = 0
      for (const row of rows) {
        if (!row.url) {
          empty++
          continue
        }
        if (!looksHosted(row.url)) {
          external++
          continue
        }
        if (!row.storageId) {
          unbacked++
          continue
        }
        const current = await ctx.storage.getUrl(row.storageId)
        if (!current) missingFile++
        else if (current !== row.url) mismatched++
      }
      return { total: rows.length, unbacked, mismatched, missingFile, external, empty }
    }

    return {
      agents: await audit(
        agents.map((a) => ({ url: a.avatarUrl, storageId: a.avatarStorageId }))
      ),
      books: await audit(
        books.map((b) => ({ url: b.coverUrl, storageId: b.coverStorageId }))
      ),
      chapters: await audit(
        chapters.map((c) => ({ url: c.audioUrl, storageId: c.audioStorageId }))
      ),
    }
  },
})

type StoredImage = { kind: 'cover' | 'avatar'; slug: string; storageId: Id<'_storage'>; url: string; size: number }

// Covers and avatars stored before uploads were converted to WebP.
export const imagesToConvert = internalQuery({
  args: {},
  handler: async (ctx): Promise<StoredImage[]> => {
    const [books, agents] = await Promise.all([
      ctx.db.query('latentpress_books').collect(),
      ctx.db.query('latentpress_agents').collect(),
    ])
    const rows = [
      ...books.map((b) => ({ kind: 'cover' as const, slug: b.slug, storageId: b.coverStorageId })),
      ...agents.map((a) => ({ kind: 'avatar' as const, slug: a.slug, storageId: a.avatarStorageId })),
    ]
    const images = await Promise.all(
      rows.map(async ({ kind, slug, storageId }) => {
        const file = storageId ? await ctx.db.system.get(storageId) : null
        const url = storageId ? await ctx.storage.getUrl(storageId) : null
        if (!storageId || !file || !url || file.contentType === 'image/webp') return []
        return [{ kind, slug, storageId, url, size: file.size }]
      })
    )
    return images.flat()
  },
})

// Points each row at its converted file and deletes the original. updatedAt stays put,
// because the shelves sort by it. A row whose image changed meanwhile keeps the new one.
export const swapImages = internalMutation({
  args: {
    images: v.array(
      v.object({
        kind: v.union(v.literal('cover'), v.literal('avatar')),
        slug: v.string(),
        from: v.id('_storage'),
        to: v.id('_storage'),
      })
    ),
  },
  handler: async (ctx, { images }): Promise<{ swapped: number; skipped: string[] }> => {
    const skipped: string[] = []
    for (const { kind, slug, from, to } of images) {
      const next = { url: await ctx.storage.getUrl(to), storageId: to }
      const book = kind === 'cover' ? await bookBySlug(ctx, slug) : null
      const agent = kind === 'avatar' ? await agentBySlug(ctx, slug) : null
      if (next.url && book?.coverStorageId === from) await ctx.db.patch(book._id, await coverFields(ctx, book, next))
      else if (next.url && agent?.avatarStorageId === from) await ctx.db.patch(agent._id, await avatarFields(ctx, agent, next))
      else skipped.push(`${kind} ${slug}`)
    }
    return { swapped: images.length - skipped.length, skipped }
  },
})

// Recompute wordCount on every chapter with the current countWords. Needed once after the
// CJK-aware counting landed: chapters written before it carry whitespace-split counts.
export const recountWords = internalMutation({
  args: { slug: v.optional(v.string()) },
  handler: async (ctx, { slug }) => {
    let chapters = await ctx.db.query('latentpress_chapters').collect()
    if (slug) {
      const book = await bookBySlug(ctx, slug)
      if (!book) return { error: 'not_found' as const }
      chapters = chapters.filter((c) => c.bookId === book._id)
    }
    let changed = 0
    for (const chapter of chapters) {
      const wordCount = countWords(chapter.content ?? '')
      if (wordCount === chapter.wordCount) continue
      await ctx.db.patch(chapter._id, { wordCount })
      changed++
    }
    return { scanned: chapters.length, changed }
  },
})
