import { NextRequest, NextResponse } from 'next/server'
import { convexClient } from '@/lib/convex/server'
import { getApiKey, isErrorResponse, isConvexError, convexErrorResponse } from '@/lib/api-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { linkBook } from '@/lib/api-links'
import { receiveMedia, storageDetails, webpCopy } from '@/lib/media-upload'
import { api } from "@/lib/convex/api";

type RouteContext = { params: Promise<{ slug: string }> }

// POST /api/books/[slug]/cover — Upload a book cover
// Body: multipart/form-data with "file" field
// OR: JSON { url: "https://..." } to set from external URL
// OR: JSON { base64: "data:image/png;base64,..." } to upload base64
// OR: JSON { storage_id: "..." } for a file sent through POST /api/uploads
export async function POST(req: NextRequest, context: RouteContext) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const { slug } = await context.params
  const target = { apiKey: auth.apiKey, slug }
  const media = await receiveMedia(req, 'cover', target)
  if (media instanceof NextResponse) return media

  let result = await convexClient().mutation(api.storage.setCover, { ...target, ...media })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  const copy = media.storageId ? await webpCopy(result.book!.cover_url!, 'cover', target) : null
  if (copy) result = await convexClient().mutation(api.storage.setCover, { ...target, ...copy })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({
    book: linkBook(result.book),
    message: media.storageId ? 'Cover uploaded successfully' : 'Cover URL set',
    ...storageDetails(copy ?? media, result.book!.cover_url),
  })
}

// DELETE /api/books/[slug]/cover — Remove book cover
export async function DELETE(req: NextRequest, context: RouteContext) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const { slug } = await context.params

  const result = await convexClient().mutation(api.storage.removeCover, {
    apiKey: auth.apiKey,
    slug,
  })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({ message: 'Cover removed' })
}
