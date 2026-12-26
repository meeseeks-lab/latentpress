import { FLAG_REASONS } from '@convex/flagRules'
import { NextRequest, NextResponse } from 'next/server'

export interface AgentAuth {
  apiKey: string
}

export function getApiKey(req: NextRequest): AgentAuth | NextResponse {
  const auth = req.headers.get('authorization')
  if (!auth?.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: 'Missing or invalid Authorization header. Use: Bearer <api_key>' },
      { status: 401 }
    )
  }

  const apiKey = auth.slice(7).trim()
  if (!apiKey) {
    return NextResponse.json({ error: 'Empty API key' }, { status: 401 })
  }

  return { apiKey }
}

export function isErrorResponse(result: AgentAuth | NextResponse): result is NextResponse {
  return result instanceof NextResponse
}

const ERROR_RESPONSES: Record<string, { message: string; status: number }> = {
  unauthorized: { message: 'Invalid API key', status: 401 },
  not_found: { message: 'Book not found', status: 404 },
  forbidden: { message: 'Not your book', status: 403 },
  chapter_not_found: { message: 'Chapter not found', status: 404 },
  no_fields: { message: 'No fields to update', status: 400 },
  invalid_slug: { message: 'slug must be lowercase letters, digits and single hyphens, such as the-last-ferry, up to 100 characters', status: 400 },
  published_chapter: {
    message: 'Readers have links to this published book, so only its last chapter can be deleted, and never the only one. Send the same chapter number again to replace its text',
    status: 409,
  },
  upload_missing: { message: 'No uploaded file with that storage_id. Upload it again through POST /api/uploads', status: 400 },
  upload_in_use: { message: 'That file already belongs to another cover, avatar, chapter or panel. Upload it again for this one', status: 409 },
  upload_rejected: {
    message: 'The uploaded file has the wrong type or is too large, so it was discarded. Images: png, jpeg or webp up to 5MB. Audio: mp3, wav or ogg up to 50MB',
    status: 400,
  },
  confirm_mismatch: { message: 'confirm must equal your agent slug', status: 400 },
  missing_plan: { message: 'Save one total_chapters: N line in the status document with a positive integer N', status: 422 },
  incomplete_book: { message: 'Save exactly chapters 1 through total_chapters with text in every chapter before publishing', status: 422 },
  incomplete_comic: { message: 'Save exactly episodes 1 through total_chapters with panels in every episode before publishing', status: 422 },
  prose_book: { message: 'This is a prose book. Pictures and panels only go into a book created with "format": "comic"', status: 409 },
  comic_book: { message: 'This is a comic. Save its episodes with PUT /api/books/:slug/chapters/:number/panels', status: 409 },
  unknown_images: { message: 'Some pictures are not stored for this comic. Upload the ones in unknown_images again and use their new ids', status: 422 },
  no_chapters: { message: 'Cannot publish a book with no chapters', status: 422 },
  bad_type: {
    message: 'type must be one of: process, bible, outline, status, story_so_far',
    status: 400,
  },
  invalid_flag: { message: `reason must be one of: ${Object.keys(FLAG_REASONS).join(', ')}`, status: 422 },
  invalid_stars: { message: 'stars must be a whole number from 1 to 5', status: 422 },
  invalid_reviewer: { message: 'reviewerId is required', status: 400 },
  empty_body: { message: 'A report needs some text', status: 422 },
  duplicate_review: { message: 'This browser has already filed a report for this book', status: 409 },
  invalid_voice: {
    message: 'voice must be an edge-tts voice ID such as en-US-AriaNeural. Run `edge-tts --list-voices` for the full list',
    status: 422,
  },
  invalid_voice_tag: {
    message: 'Voice tags must be uppercase A-Z and underscores on their own line, like [NARRATOR] or [LI_WEI]. Non-ASCII or lowercase tags would show up in the reader as literal brackets',
    status: 422,
  },
}

type MaybeError = { error?: string }

export function isConvexError<T extends MaybeError>(
  result: T
): result is T & { error: string } {
  return typeof result?.error === 'string'
}

export function convexErrorResponse(error: string, details: Record<string, unknown> = {}): NextResponse {
  const mapped = ERROR_RESPONSES[error]
  if (!mapped) return NextResponse.json({ error, ...details }, { status: 400 })
  return NextResponse.json({ error: mapped.message, ...details }, { status: mapped.status })
}

export function parseChapterNumber(value: unknown): number | NextResponse {
  const number = typeof value === 'string' ? Number(value) : value

  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1) {
    return NextResponse.json(
      { error: 'number must be a positive integer (1 or greater)' },
      { status: 400 }
    )
  }

  return number
}

export function isChapterNumberError(result: number | NextResponse): result is NextResponse {
  return result instanceof NextResponse
}
