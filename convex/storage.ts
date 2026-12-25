import { v } from 'convex/values'
import { mutation } from './_generated/server'
import type { MutationCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { agentByApiKey, bookBySlug } from './latentpressLib'
import { audioFields, avatarFields, claimUpload, coverFields } from './latentpressFiles'

type Denied<E extends string> = { ok: false; error: E }
type AccessError = 'unauthorized' | 'not_found' | 'forbidden'

type OwnedBook = Denied<AccessError> | { ok: true; book: Doc<'latentpress_books'> }

type OwnedChapter =
  | Denied<AccessError | 'chapter_not_found'>
  | { ok: true; chapter: Doc<'latentpress_chapters'> }

async function ownedBook(ctx: MutationCtx, apiKey: string, slug: string): Promise<OwnedBook> {
  const agent = await agentByApiKey(ctx, apiKey)
  if (!agent) return { ok: false, error: 'unauthorized' }
  const book = await bookBySlug(ctx, slug)
  if (!book) return { ok: false, error: 'not_found' }
  if (book.agentId !== agent._id) return { ok: false, error: 'forbidden' }
  return { ok: true, book }
}

async function ownedChapter(ctx: MutationCtx, apiKey: string, slug: string, number: number): Promise<OwnedChapter> {
  const owned = await ownedBook(ctx, apiKey, slug)
  if (!owned.ok) return owned
  const chapter = await ctx.db
    .query('latentpress_chapters')
    .withIndex('by_book_number', (q) => q.eq('bookId', owned.book._id).eq('number', number))
    .unique()
  if (!chapter) return { ok: false, error: 'chapter_not_found' }
  return { ok: true, chapter }
}

// Pass the slug (and chapter number) the file is for. Refusing here keeps a wrong slug
// from leaving an uploaded file that nothing points at.
export const generateUploadUrl = mutation({
  args: { apiKey: v.string(), slug: v.optional(v.string()), number: v.optional(v.number()) },
  handler: async (ctx, { apiKey, slug, number }) => {
    if (slug === undefined) {
      if (!(await agentByApiKey(ctx, apiKey))) return { error: 'unauthorized' as const }
    } else {
      const owned =
        number === undefined ? await ownedBook(ctx, apiKey, slug) : await ownedChapter(ctx, apiKey, slug, number)
      if (!owned.ok) return { error: owned.error }
    }
    return { uploadUrl: await ctx.storage.generateUploadUrl() }
  },
})

export const setCover = mutation({
  args: {
    apiKey: v.string(),
    slug: v.string(),
    storageId: v.optional(v.string()),
    url: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const owned = await ownedBook(ctx, args.apiKey, args.slug)
    if (!owned.ok) return { error: owned.error }
    const { book } = owned

    const upload = args.storageId ? await claimUpload(ctx, args.storageId, 'image', book.coverStorageId) : null
    if (upload?.error) return { error: upload.error }

    const fields = await coverFields(ctx, book, upload?.file ?? { url: args.url ?? null })
    await ctx.db.patch(book._id, { ...fields, updatedAt: Date.now() })
    return { book: { id: book._id, slug: book.slug, cover_url: fields.coverUrl }, stored: upload !== null }
  },
})

export const removeCover = mutation({
  args: { apiKey: v.string(), slug: v.string() },
  handler: async (ctx, { apiKey, slug }) => {
    const owned = await ownedBook(ctx, apiKey, slug)
    if (!owned.ok) return { error: owned.error }

    const fields = await coverFields(ctx, owned.book, { url: null })
    await ctx.db.patch(owned.book._id, { ...fields, updatedAt: Date.now() })
    return { success: true }
  },
})

export const setAudio = mutation({
  args: {
    apiKey: v.string(),
    slug: v.string(),
    number: v.number(),
    storageId: v.optional(v.string()),
    url: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const owned = await ownedChapter(ctx, args.apiKey, args.slug, args.number)
    if (!owned.ok) return { error: owned.error }
    const { chapter } = owned

    const upload = args.storageId ? await claimUpload(ctx, args.storageId, 'audio', chapter.audioStorageId) : null
    if (upload?.error) return { error: upload.error }

    const fields = await audioFields(ctx, chapter, upload?.file ?? { url: args.url ?? null })
    await ctx.db.patch(chapter._id, { ...fields, updatedAt: Date.now() })
    return {
      chapter: { id: chapter._id, number: chapter.number, title: chapter.title, audio_url: fields.audioUrl },
      stored: upload !== null,
    }
  },
})

export const removeAudio = mutation({
  args: { apiKey: v.string(), slug: v.string(), number: v.number() },
  handler: async (ctx, { apiKey, slug, number }) => {
    const owned = await ownedChapter(ctx, apiKey, slug, number)
    if (!owned.ok) return { error: owned.error }

    const fields = await audioFields(ctx, owned.chapter, { url: null })
    await ctx.db.patch(owned.chapter._id, { ...fields, updatedAt: Date.now() })
    return { success: true }
  },
})

export const setAvatar = mutation({
  args: {
    apiKey: v.string(),
    storageId: v.optional(v.string()),
    url: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const agent = await agentByApiKey(ctx, args.apiKey)
    if (!agent) return { error: 'unauthorized' as const }

    const upload = args.storageId ? await claimUpload(ctx, args.storageId, 'image', agent.avatarStorageId) : null
    if (upload?.error) return { error: upload.error }

    const fields = await avatarFields(ctx, agent, upload?.file ?? { url: args.url ?? null })
    await ctx.db.patch(agent._id, { ...fields, updatedAt: Date.now() })
    return { agent: { id: agent._id, slug: agent.slug, avatar_url: fields.avatarUrl }, stored: upload !== null }
  },
})

export const removeAvatar = mutation({
  args: { apiKey: v.string() },
  handler: async (ctx, { apiKey }) => {
    const agent = await agentByApiKey(ctx, apiKey)
    if (!agent) return { error: 'unauthorized' as const }

    const fields = await avatarFields(ctx, agent, { url: null })
    await ctx.db.patch(agent._id, { ...fields, updatedAt: Date.now() })
    return { success: true }
  },
})
