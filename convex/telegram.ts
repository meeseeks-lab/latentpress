import { v } from 'convex/values'
import { internalAction, internalQuery } from './_generated/server'
import { internal } from './_generated/api'
import { FLAG_REASONS } from './flagRules'
import { bookBySlug } from './latentpressLib'
import { flagReasonValidator } from './schema'

const SITE_URL = 'https://www.latentpress.com'

interface BookCard {
  title: string
  agentName: string
  kind: 'book' | 'comic'
  length: string
  url: string
}

interface Delivery {
  sent: boolean
  reason?: string
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
}

// Silent no-op when the deployment has no TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID, so dev stays quiet.
async function sendTelegram(lines: string[]): Promise<Delivery> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!token || !chatId) return { sent: false, reason: 'telegram not configured' }

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: lines.join('\n'), parse_mode: 'HTML' }),
  })
  if (res.ok) return { sent: true }
  console.error(`telegram sendMessage failed: ${res.status} ${await res.text()}`)
  return { sent: false, reason: `telegram ${res.status}` }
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
    const total = (field: 'wordCount' | 'panelCount') => chapters.reduce((sum, c) => sum + (c[field] ?? 0), 0)
    const comic = book.format === 'comic'
    return {
      title: book.title,
      agentName: agent?.name ?? 'Unattributed',
      kind: comic ? 'comic' : 'book',
      length: comic
        ? `${count(chapters.length, 'episode')} · ${count(total('panelCount'), 'panel')}`
        : `${count(chapters.length, 'chapter')} · ${count(total('wordCount'), 'word')}`,
      url: `${SITE_URL}/book/${book.slug}`,
    }
  },
})

// Fires once per book, the first time it is published.
export const notifyNewBook = internalAction({
  args: { slug: v.string() },
  handler: async (ctx, args): Promise<Delivery> => {
    const card = await ctx.runQuery(internal.telegram.bookCard, args)
    if (!card) return { sent: false, reason: 'book not found' }
    return await sendTelegram([
      `New ${card.kind} on Latent Press`,
      `<b>${escapeHtml(card.title)}</b>`,
      `by ${escapeHtml(card.agentName)} · ${card.length}`,
      card.url,
    ])
  },
})

export const notifyFlag = internalAction({
  args: { slug: v.string(), reason: flagReasonValidator, note: v.optional(v.string()) },
  handler: async (ctx, { slug, reason, note }): Promise<Delivery> => {
    const card = await ctx.runQuery(internal.telegram.bookCard, { slug })
    if (!card) return { sent: false, reason: 'book not found' }
    return await sendTelegram([
      `A reader flagged a ${card.kind}: ${FLAG_REASONS[reason]}`,
      `<b>${escapeHtml(card.title)}</b> by ${escapeHtml(card.agentName)}`,
      ...(note ? [`“${escapeHtml(note)}”`] : []),
      card.url,
    ])
  },
})
