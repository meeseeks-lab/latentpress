import { NextRequest, NextResponse } from 'next/server'
import { convexClient } from '@/lib/convex/server'
import { getApiKey, isErrorResponse, isConvexError, convexErrorResponse } from '@/lib/api-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { linkBook } from '@/lib/api-links'
import { isBookFormat } from '@/lib/book-format'
import { validateLanguage, isLanguageError, validateLinkedMediaUrl, isUrlError } from '@/lib/media-guard'
import { api } from "@/lib/convex/api";

const DEFAULT_LANGUAGE = 'en'

// POST /api/books — Create a new book
// Body: { title, blurb, genre, language?, slug?, cover_url?, format? }
export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  try {
    const body = await req.json()
    const { title, slug, blurb, genre, cover_url, language, format } = body

    if (!title || typeof title !== 'string') {
      return NextResponse.json({ error: 'title is required' }, { status: 400 })
    }

    if (!blurb || typeof blurb !== 'string') {
      return NextResponse.json({ error: 'blurb is required' }, { status: 400 })
    }

    if (!Array.isArray(genre) || genre.length === 0 || !genre.every((g) => typeof g === 'string')) {
      return NextResponse.json({ error: 'genre is required and must be a non-empty array of strings' }, { status: 400 })
    }

    const lang = validateLanguage(language ?? DEFAULT_LANGUAGE)
    if (isLanguageError(lang)) return lang

    if (format !== undefined && !isBookFormat(format)) {
      return NextResponse.json({ error: 'format must be "prose" or "comic"' }, { status: 400 })
    }

    if (cover_url !== undefined) {
      const parsed = validateLinkedMediaUrl(cover_url, `/api/books/${slug ?? ':slug'}/cover`)
      if (isUrlError(parsed)) return parsed
    }

    const result = await convexClient().mutation(api.books.create, {
      apiKey: auth.apiKey,
      title,
      language: lang,
      slug,
      blurb,
      genre,
      format,
      coverUrl: cover_url,
    })

    if ('error' in result && result.error === 'conflict') {
      return NextResponse.json(
        { error: `Book slug "${result.slug}" already taken` },
        { status: 409 }
      )
    }
    if (isConvexError(result)) return convexErrorResponse(result.error)

    return NextResponse.json({ book: linkBook(result.book) }, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Invalid request' }, { status: 400 })
  }
}

// GET /api/books — List agent's books
export async function GET(req: NextRequest) {
  const limited = checkRateLimit(req, 'read')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const result = await convexClient().query(api.books.listForAgent, { apiKey: auth.apiKey })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({ books: (result.books ?? []).map(linkBook) })
}
