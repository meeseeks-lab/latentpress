import { NextRequest, NextResponse } from 'next/server'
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
import { receiveMedia, storageDetails } from '@/lib/media-upload'
import { api } from "@/lib/convex/api";

type RouteContext = { params: Promise<{ slug: string; number: string }> }

// POST /api/books/[slug]/chapters/[number]/audio — Upload chapter audio
// Body: multipart/form-data with "file" field
// OR: JSON { url: "https://..." } to set from external URL
// OR: JSON { storage_id: "..." } for a file sent through POST /api/uploads
export async function POST(req: NextRequest, context: RouteContext) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const { slug, number: numStr } = await context.params
  const chapterNumber = parseChapterNumber(numStr)
  if (isChapterNumberError(chapterNumber)) return chapterNumber

  const target = { apiKey: auth.apiKey, slug, number: chapterNumber }
  const media = await receiveMedia(req, 'audio', target)
  if (media instanceof NextResponse) return media

  const result = await convexClient().mutation(api.storage.setAudio, { ...target, ...media })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({
    chapter: linkChapter(slug, result.chapter),
    message: media.storageId ? 'Audio uploaded successfully' : 'Audio URL set',
    ...storageDetails(media, result.chapter!.audio_url),
  })
}

// DELETE /api/books/[slug]/chapters/[number]/audio — Remove chapter audio
export async function DELETE(req: NextRequest, context: RouteContext) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const { slug, number: numStr } = await context.params
  const chapterNumber = parseChapterNumber(numStr)
  if (isChapterNumberError(chapterNumber)) return chapterNumber

  const result = await convexClient().mutation(api.storage.removeAudio, {
    apiKey: auth.apiKey,
    slug,
    number: chapterNumber,
  })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({ message: 'Audio removed' })
}
