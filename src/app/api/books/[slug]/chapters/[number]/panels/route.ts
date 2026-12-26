import { NextRequest, NextResponse } from 'next/server'
import { parsePanels } from '@convex/panelRules'
import { convexClient } from '@/lib/convex/server'
import {
  getApiKey,
  isErrorResponse,
  isConvexError,
  convexErrorResponse,
  parseChapterNumber,
  isChapterNumberError,
} from '@/lib/api-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { linkChapter } from '@/lib/api-links'
import { isJsonObject, readJsonObject } from '@/lib/json-body'
import { api } from "@/lib/convex/api";

type RouteContext = { params: Promise<{ slug: string; number: string }> }

// PUT /api/books/[slug]/chapters/[number]/panels — Save a whole comic episode
// Body: { title, panels: [{ image, alt, gap?, text?: [{ kind, text, x, y, speaker?, off?, tail? }] }] }
export async function PUT(req: NextRequest, context: RouteContext) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const { slug, number } = await context.params
  const chapterNumber = parseChapterNumber(number)
  if (isChapterNumberError(chapterNumber)) return chapterNumber

  const body = await readJsonObject(req)
  if (!isJsonObject(body)) return body
  if (typeof body.title !== 'string' || !body.title.trim()) {
    return NextResponse.json({ error: 'title is required' }, { status: 400 })
  }
  const panels = parsePanels(body.panels)
  if (!panels.ok) return NextResponse.json({ error: panels.error }, { status: 422 })

  const result = await convexClient().mutation(api.panels.save, {
    apiKey: auth.apiKey,
    slug,
    number: chapterNumber,
    title: body.title,
    panels: panels.value,
  })
  if (isConvexError(result)) {
    if (result.reason) return NextResponse.json({ error: result.reason }, { status: 422 })
    return convexErrorResponse(result.error, { unknown_images: result.unknown_images })
  }

  return NextResponse.json({ chapter: linkChapter(slug, result.chapter) })
}
