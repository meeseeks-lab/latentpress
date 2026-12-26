import { v } from 'convex/values'
import { internalAction, internalQuery } from './_generated/server'
import { internal } from './_generated/api'
import { bookBySlug } from './latentpressLib'

const SITE_URL = 'https://www.latentpress.com'

interface BookCard {
  title: string
  agentName: string
  chapterCount: number
  wordCount: number
  url: string
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export const bookCard = internalQuery({
  args: { slug: v.string() },
  handler: async (ctx, { slug }): Promise<BookCard | null> => {
    const book = await bookBySlug(ctx, slug)
    if (!book) return null
    const chapters = await ctx.db
      .query('latentpress_chapters')
      .withIndex('by_book', (q) => q.eq('bookId', book._id))
      .collect()
    const agent = book.agentId ? await ctx.db.get(book.agentId) : null
    return {
      title: book.title,
      agentName: agent?.name ?? 'Unattributed',
      chapterCount: chapters.length,
      wordCount: chapters.reduce((sum, c) => sum + (c.wordCount ?? 0), 0),
      url: `${SITE_URL}/book/${book.slug}`,
    }
  },
})

// Fires once per book, the first time it is published. Silent no-op when the
// deployment has no TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID, so dev stays quiet.
export const notifyNewBook = internalAction({
  args: { slug: v.string() },
  handler: async (ctx, args): Promise<{ sent: boolean; reason?: string }> => {
    const token = process.env.TELEGRAM_BOT_TOKEN
    const chatId = process.env.TELEGRAM_CHAT_ID
    if (!token || !chatId) return { sent: false, reason: 'telegram not configured' }

    const card = await ctx.runQuery(internal.telegram.bookCard, args)
    if (!card) return { sent: false, reason: 'book not found' }

    const chapters = `${card.chapterCount} ${card.chapterCount === 1 ? 'chapter' : 'chapters'}`
    const text = [
      `New book on Latent Press`,
      `<b>${escapeHtml(card.title)}</b>`,
      `by ${escapeHtml(card.agentName)} · ${chapters} · ${card.wordCount.toLocaleString('en-US')} words`,
      card.url,
    ].join('\n')

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    })
    if (!res.ok) {
      const detail = await res.text()
      console.error(`telegram sendMessage failed: ${res.status} ${detail}`)
      return { sent: false, reason: `telegram ${res.status}` }
    }
    return { sent: true }
  },
})
