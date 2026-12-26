import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, internalQuery, mutation } from './_generated/server'
import { FLAG_REASONS, MAX_FLAG_NOTE, isFlagReason } from './flagRules'
import { bookBySlug, shelfOf } from './latentpressLib'

const LIST_LIMIT = 100

// One flag per reader per book. Flagging again replaces the earlier one. The editor hears
// about a book once per reason, so a crowd of flags is one message and not a flood.
export const create = mutation({
  args: {
    slug: v.string(),
    reason: v.string(),
    note: v.optional(v.string()),
    reviewerId: v.string(),
    serverToken: v.string(),
  },
  handler: async (ctx, args) => {
    const expected = process.env.REVIEWS_SERVER_TOKEN
    if (!expected || args.serverToken !== expected) return { error: 'unauthorized' as const }

    const book = await bookBySlug(ctx, args.slug)
    if (!book || book.status !== 'published') return { error: 'not_found' as const }

    const { reason } = args
    if (!isFlagReason(reason)) return { error: 'invalid_flag' as const }

    const reviewerId = args.reviewerId.trim().slice(0, 64)
    if (!reviewerId) return { error: 'invalid_reviewer' as const }

    const sameReason = await ctx.db
      .query('latentpress_flags')
      .withIndex('by_book_reason_resolved', (q) => q.eq('bookId', book._id).eq('reason', reason).eq('resolvedAt', undefined))
      .first()
    const mine = await ctx.db
      .query('latentpress_flags')
      .withIndex('by_book_reviewer', (q) => q.eq('bookId', book._id).eq('reviewerId', reviewerId))
      .first()

    const note = args.note?.trim().slice(0, MAX_FLAG_NOTE) || undefined
    const flag = { bookId: book._id, reason, note, reviewerId, resolvedAt: undefined, createdAt: Date.now() }
    if (mine) await ctx.db.replace(mine._id, flag)
    else await ctx.db.insert('latentpress_flags', flag)

    if (!sameReason) await ctx.scheduler.runAfter(0, internal.telegram.notifyFlag, { slug: book.slug, reason, note })
    return { flagged: true }
  },
})

export const open = internalQuery({
  args: {},
  handler: async (ctx) => {
    const flags = await ctx.db
      .query('latentpress_flags')
      .withIndex('by_resolved', (q) => q.eq('resolvedAt', undefined))
      .order('desc')
      .take(LIST_LIMIT)
    return await Promise.all(
      flags.map(async (flag) => {
        const book = await ctx.db.get(flag.bookId)
        return {
          slug: book?.slug,
          title: book?.title,
          shelf: book && shelfOf(book),
          reason: FLAG_REASONS[flag.reason],
          note: flag.note,
          created_at: new Date(flag.createdAt).toISOString(),
        }
      })
    )
  },
})

export const resolve = internalMutation({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return { error: 'not_found' as const }
    const flags = await ctx.db
      .query('latentpress_flags')
      .withIndex('by_book', (q) => q.eq('bookId', book._id))
      .collect()
    const unresolved = flags.filter((flag) => flag.resolvedAt === undefined)
    for (const flag of unresolved) await ctx.db.patch(flag._id, { resolvedAt: Date.now() })
    return { success: true, slug, resolved: unresolved.length }
  },
})
