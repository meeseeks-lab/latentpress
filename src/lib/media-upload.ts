import { NextRequest, NextResponse } from 'next/server'
import { MEDIA_RULES, type MediaKind } from '@convex/mediaRules'
import { convexClient } from '@/lib/convex/server'
import { api } from '@/lib/convex/api'
import { convexErrorResponse, isConvexError } from '@/lib/api-auth'
import { isJsonObject, readJsonObject } from '@/lib/json-body'
import { isUrlError, validateExternalUrl } from '@/lib/media-guard'
import { toWebp, type ImageRole } from '@/lib/webp'

export type MediaRole = ImageRole | 'audio'

export interface MediaTarget {
  apiKey: string
  slug?: string
  number?: number
}

export type ReceivedMedia =
  | { url: string; storageId?: undefined }
  | { storageId: string; url?: undefined }

interface MediaFile {
  bytes: Uint8Array<ArrayBuffer>
  mimeType: string
}

const DATA_URI = /^data:([\w.+-]+\/[\w.+-]+);base64,(.+)$/

function badRequest(error: string): NextResponse {
  return NextResponse.json({ error }, { status: 400 })
}

async function readMultipart(req: NextRequest): Promise<MediaFile | NextResponse> {
  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof Blob)) return badRequest('Missing "file" field in form data')
  return { bytes: new Uint8Array(await file.arrayBuffer()), mimeType: file.type }
}

function readBase64(value: string): MediaFile | NextResponse {
  if (!value.startsWith('data:')) return { bytes: new Uint8Array(Buffer.from(value, 'base64')), mimeType: 'image/png' }
  const match = DATA_URI.exec(value)
  if (!match) return badRequest('Invalid base64 data URI')
  return { bytes: new Uint8Array(Buffer.from(match[2], 'base64')), mimeType: match[1] }
}

function kindOf(role: MediaRole): MediaKind {
  return role === 'audio' ? 'audio' : 'image'
}

async function storeFile(file: MediaFile, role: MediaRole, target: MediaTarget): Promise<ReceivedMedia | NextResponse> {
  const { types, maxBytes } = MEDIA_RULES[kindOf(role)]
  if (!types.includes(file.mimeType)) {
    return badRequest(`Invalid file type: ${file.mimeType || 'unknown'}. Allowed: ${types.join(', ')}`)
  }
  if (file.bytes.byteLength > maxBytes) return badRequest(`File too large. Max: ${maxBytes / 1024 / 1024}MB`)

  const ready = role === 'audio' ? file : await toWebp(file.bytes, role)
  if (!ready) return badRequest('That file could not be read as an image')

  const upload = await convexClient().mutation(api.storage.generateUploadUrl, target)
  if (isConvexError(upload)) return convexErrorResponse(upload.error)

  const stored = await fetch(upload.uploadUrl!, {
    method: 'POST',
    headers: { 'Content-Type': ready.mimeType },
    body: ready.bytes,
  })
  if (!stored.ok) return NextResponse.json({ error: 'Upload failed' }, { status: 502 })

  const { storageId }: { storageId: string } = await stored.json()
  return { storageId }
}

export async function receiveMedia(
  req: NextRequest,
  role: MediaRole,
  target: MediaTarget
): Promise<ReceivedMedia | NextResponse> {
  if (req.headers.get('content-type')?.includes('multipart/form-data')) {
    const file = await readMultipart(req)
    return file instanceof NextResponse ? file : storeFile(file, role, target)
  }

  const body = await readJsonObject(req)
  if (!isJsonObject(body)) return body

  if (body.url) {
    const parsed = validateExternalUrl(body.url)
    return isUrlError(parsed) ? parsed : { url: String(body.url) }
  }
  if (typeof body.storage_id === 'string' && body.storage_id) return { storageId: body.storage_id }
  if (role !== 'audio' && typeof body.base64 === 'string' && body.base64) {
    const file = readBase64(body.base64)
    return file instanceof NextResponse ? file : storeFile(file, role, target)
  }

  const base64 = role !== 'audio' ? ', { "base64": "..." }' : ''
  return badRequest(`Provide a multipart "file", { "url": "https://..." }${base64}, or { "storage_id": "..." } from POST /api/uploads`)
}

// A file sent straight to storage never passed through here, so it is converted once it is
// attached. Attaching the copy deletes the file it replaces.
export async function webpCopy(url: string, role: ImageRole, target: MediaTarget): Promise<ReceivedMedia | null> {
  const original = await fetch(url)
  const mimeType = original.headers.get('content-type') ?? ''
  if (!original.ok || mimeType === 'image/webp') return null
  const copy = await storeFile({ bytes: new Uint8Array(await original.arrayBuffer()), mimeType }, role, target)
  return copy instanceof NextResponse ? null : copy
}

export function storageDetails(media: ReceivedMedia, publicUrl: string | null) {
  return media.storageId ? { storage: { storageId: media.storageId, publicUrl } } : {}
}
