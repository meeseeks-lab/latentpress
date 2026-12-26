import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, mutation } from './_generated/server'
import { chapterMeta } from './chapters'
import { ownedBook } from './latentpressAccess'
import { claimUpload } from './latentpressFiles'
import { moveChapterCount } from './latentpressLib'
import { deleteImage, findImages, replacePanels } from './latentpressPanels'
import { PANEL_LIMITS, panelValidator, parsePanels } from './panelRules'

const MAX_SIDE = 20_000
const SWEEP_BATCH = 200

const isSide = (side: number): boolean => Number.isInteger(side) && side > 0 && side <= MAX_SIDE

// A picture over the host's body limit goes straight to storage. The API reads it back
// through here to convert and measure it before addImage records the copy.
export const readUpload = mutation({
  args: { apiKey: v.string(), slug: v.string(), storageId: v.string() },
  handler: async (ctx, { apiKey, slug, storageId }) => {
    const owned = await ownedBook(ctx, apiKey, slug)
    if (!owned.ok) return { error: owned.error }
    if (owned.book.format !== 'comic') return { error: 'prose_book' as const }
    const upload = await claimUpload(ctx, storageId, 'image', null)
    if (upload.error) return { error: upload.error }
    return { url: upload.file.url }
  },
})

export const addImage = mutation({
  args: {
    apiKey: v.string(),
    slug: v.string(),
    storageId: v.string(),
    width: v.number(),
    height: v.number(),
    original: v.optional(v.string()),
  },
  handler: async (ctx, { apiKey, slug, storageId, width, height, original }) => {
    const owned = await ownedBook(ctx, apiKey, slug)
    if (!owned.ok) return { error: owned.error }
    if (owned.book.format !== 'comic') return { error: 'prose_book' as const }
    if (!isSide(width) || !isSide(height)) return { error: 'upload_rejected' as const }

    const upload = await claimUpload(ctx, storageId, 'image', null)
    if (upload.error) return { error: upload.error }
    const stored = upload.file.storageId
    if (!stored) return { error: 'upload_missing' as const }

    const id = await ctx.db.insert('latentpress_images', {
      bookId: owned.book._id,
      storageId: stored,
      width,
      height,
      createdAt: Date.now(),
    })
    const converted = original ? await claimUpload(ctx, original, 'image', null) : null
    if (converted && !converted.error && converted.file.storageId) await ctx.storage.delete(converted.file.storageId)
    return { image: { id, url: upload.file.url, width, height } }
  },
})

// Replaces the whole episode, so sending the same one twice changes nothing.
export const save = mutation({
  args: {
    apiKey: v.string(),
    slug: v.string(),
    number: v.number(),
    title: v.string(),
    panels: v.array(panelValidator),
  },
  handler: async (ctx, args) => {
    const owned = await ownedBook(ctx, args.apiKey, args.slug)
    if (!owned.ok) return { error: owned.error }
    const { book } = owned
    if (book.format !== 'comic') return { error: 'prose_book' as const }

    const title = args.title.trim().slice(0, PANEL_LIMITS.titleChars)
    const panels = parsePanels(args.panels)
    if (!title || !panels.ok) return { error: 'invalid_panels' as const, reason: panels.ok ? 'title is required' : panels.error }

    const { ids, unknown } = await findImages(ctx, book._id, panels.value)
    if (unknown.length > 0) return { error: 'unknown_images' as const, unknown_images: unknown }

    const existing = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book_number', (q) => q.eq('bookId', book._id).eq('number', args.number))
      .unique()

    const now = Date.now()
    const fields = { title, panelCount: panels.value.length, updatedAt: now }
    if (existing) await ctx.db.patch(existing._id, fields)
    else await moveChapterCount(ctx, book, 1)
    const chapterId =
      existing?._id ??
      (await ctx.db.insert('latentpress_chapters', {
        bookId: book._id,
        number: args.number,
        content: null,
        wordCount: null,
        audioUrl: null,
        audioStatus: null,
        createdAt: now,
        ...fields,
      }))

    await replacePanels(ctx, { _id: chapterId, bookId: book._id }, panels.value, ids)
    await ctx.db.patch(book._id, { updatedAt: now })
    const chapter = await ctx.db.get(chapterId)
    return { chapter: chapterMeta(chapter!) }
  },
})

// A long comic holds more rows than one mutation may delete, so its pictures go in batches.
export const sweepBook = internalMutation({
  args: { bookId: v.id('latentpress_books') },
  handler: async (ctx, { bookId }): Promise<void> => {
    const [panels, images] = await Promise.all([
      ctx.db.query('latentpress_panels').withIndex('by_book', (q) => q.eq('bookId', bookId)).take(SWEEP_BATCH),
      ctx.db.query('latentpress_images').withIndex('by_book', (q) => q.eq('bookId', bookId)).take(SWEEP_BATCH),
    ])
    for (const panel of panels) await ctx.db.delete(panel._id)
    for (const image of images) await deleteImage(ctx, image)
    if (panels.length === SWEEP_BATCH || images.length === SWEEP_BATCH) {
      await ctx.scheduler.runAfter(0, internal.panels.sweepBook, { bookId })
    }
  },
})
