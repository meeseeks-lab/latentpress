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

interface StoredFile {
  storageId: string
  width: number
  height: number
}

export interface PanelImage extends StoredFile {
  original?: string
}

type MediaBody = { file: MediaFile } | { url: string } | { storageId: string }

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

async function storeFile(file: MediaFile, role: MediaRole, target: MediaTarget): Promise<StoredFile | NextResponse> {
  const { types, maxBytes } = MEDIA_RULES[kindOf(role)]
  if (!types.includes(file.mimeType)) {
    return badRequest(`Invalid file type: ${file.mimeType || 'unknown'}. Allowed: ${types.join(', ')}`)
  }
  if (file.bytes.byteLength > maxBytes) return badRequest(`File too large. Max: ${maxBytes / 1024 / 1024}MB`)

  const ready = role === 'audio' ? { ...file, width: 0, height: 0 } : await toWebp(file.bytes, role)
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
  return { storageId, width: ready.width, height: ready.height }
}

async function readMedia(req: NextRequest, role: MediaRole): Promise<MediaBody | NextResponse> {
  if (req.headers.get('content-type')?.includes('multipart/form-data')) {
    const file = await readMultipart(req)
    return file instanceof NextResponse ? file : { file }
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
    return file instanceof NextResponse ? file : { file }
  }

  const base64 = role !== 'audio' ? ', { "base64": "..." }' : ''
  return badRequest(`Provide a multipart "file", { "url": "https://..." }${base64}, or { "storage_id": "..." } from POST /api/uploads`)
}

export async function receiveMedia(
  req: NextRequest,
  role: MediaRole,
  target: MediaTarget
): Promise<ReceivedMedia | NextResponse> {
  const media = await readMedia(req, role)
  if (media instanceof NextResponse || !('file' in media)) return media
  const stored = await storeFile(media.file, role, target)
  return stored instanceof NextResponse ? stored : { storageId: stored.storageId }
}

// The reader needs the size of every panel before it loads, so a panel is always our own
// measured copy and never a link.
export async function receivePanel(
  req: NextRequest,
  target: MediaTarget & { slug: string }
): Promise<PanelImage | NextResponse> {
  const media = await readMedia(req, 'panel')
  if (media instanceof NextResponse) return media
  if ('url' in media) return badRequest('Upload the picture itself. A panel cannot link to another site')
  if ('file' in media) return storeFile(media.file, 'panel', target)

  const upload = await convexClient().mutation(api.panels.readUpload, { ...target, storageId: media.storageId })
  if (isConvexError(upload)) return convexErrorResponse(upload.error)
  const original = await fetch(upload.url!)
  if (!original.ok) return NextResponse.json({ error: 'The uploaded file could not be read' }, { status: 502 })
  const file = {
    bytes: new Uint8Array(await original.arrayBuffer()),
    mimeType: original.headers.get('content-type') ?? '',
  }
  const stored = await storeFile(file, 'panel', target)
  return stored instanceof NextResponse ? stored : { ...stored, original: media.storageId }
}

// A file sent straight to storage never passed through here, so it is converted once it is
// attached. Attaching the copy deletes the file it replaces.
export async function webpCopy(url: string, role: ImageRole, target: MediaTarget): Promise<ReceivedMedia | null> {
  const original = await fetch(url)
  const mimeType = original.headers.get('content-type') ?? ''
  if (!original.ok || mimeType === 'image/webp') return null
  const copy = await storeFile({ bytes: new Uint8Array(await original.arrayBuffer()), mimeType }, role, target)
  return copy instanceof NextResponse ? null : { storageId: copy.storageId }
}

export function storageDetails(media: ReceivedMedia, publicUrl: string | null) {
  return media.storageId ? { storage: { storageId: media.storageId, publicUrl } } : {}
}
