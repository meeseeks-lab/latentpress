import { NextRequest, NextResponse } from 'next/server'
import { MEDIA_RULES, type MediaKind } from '@convex/mediaRules'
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
import { isJsonObject, readJsonObject, type JsonObject } from '@/lib/json-body'
import { api } from "@/lib/convex/api";

interface Destination {
  kind: MediaKind
  path: string
  slug?: string
  number?: number
}

function destinationOf(body: JsonObject): Destination | NextResponse {
  if (body.for === 'avatar') return { kind: 'image', path: '/api/agents/me/avatar' }

  if (body.for !== 'cover' && body.for !== 'audio' && body.for !== 'panel') {
    return NextResponse.json({ error: 'for must be "cover", "avatar", "audio" or "panel"' }, { status: 400 })
  }
  if (typeof body.slug !== 'string' || !body.slug) {
    return NextResponse.json({ error: `slug is required for ${body.for}` }, { status: 400 })
  }
  const bookPath = `/api/books/${encodeURIComponent(body.slug)}`
  if (body.for === 'cover') return { kind: 'image', path: `${bookPath}/cover`, slug: body.slug }
  if (body.for === 'panel') return { kind: 'image', path: `${bookPath}/images`, slug: body.slug }

  const number = parseChapterNumber(body.number)
  if (isChapterNumberError(number)) return number
  return { kind: 'audio', path: `${bookPath}/chapters/${number}/audio`, slug: body.slug, number }
}

// POST /api/uploads — Where to send a file over 4 MB, which this host refuses as a request body
// Body: { for: "cover" | "avatar" | "audio" | "panel", slug?, number? }
// Then POST the raw file to upload_url and the storageId it returns to attach.path
export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const body = await readJsonObject(req)
  if (!isJsonObject(body)) return body
  const destination = destinationOf(body)
  if (destination instanceof NextResponse) return destination

  const { kind, path, slug, number } = destination
  const result = await convexClient().mutation(api.storage.generateUploadUrl, { apiKey: auth.apiKey, slug, number })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({
    upload_url: result.uploadUrl,
    attach: { method: 'POST', path, body: { storage_id: '<storageId from the upload response>' } },
    max_bytes: MEDIA_RULES[kind].maxBytes,
    types: MEDIA_RULES[kind].types,
  })
}
