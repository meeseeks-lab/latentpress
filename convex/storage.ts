import { v } from 'convex/values'
import { mutation } from './_generated/server'
import { ownedBook, ownedChapter } from './latentpressAccess'
import { agentByApiKey } from './latentpressLib'
import { audioFields, avatarFields, claimUpload, coverFields } from './latentpressFiles'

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
