import { NextRequest, NextResponse } from 'next/server'
import { isFlagReason } from '@convex/flagRules'
import { convexClient } from '@/lib/convex/server'
import { convexErrorResponse, isConvexError } from '@/lib/api-auth'
import { isJsonObject, readJsonObject } from '@/lib/json-body'
import { checkRateLimit } from '@/lib/rate-limit'
import { api } from '@/lib/convex/api'

type RouteContext = { params: Promise<{ slug: string }> }

// POST /api/books/[slug]/flags — Tell the editor something is wrong with a book or comic.
// Open to anyone, one flag per browser per book; flagging again replaces it.
// Body: { reason, reviewerId, note?, lp_check? (honeypot) }
export async function POST(req: NextRequest, context: RouteContext): Promise<NextResponse> {
  const limited = checkRateLimit(req, 'flag')
  if (limited) return limited

  const { slug } = await context.params
  const body = await readJsonObject(req)
  if (!isJsonObject(body)) return body

  const { reason, note, reviewerId, lp_check } = body
  if (typeof lp_check === 'string' && lp_check.trim()) return NextResponse.json({ flagged: true }, { status: 201 })
  if (typeof reviewerId !== 'string' || !reviewerId.trim()) return convexErrorResponse('invalid_reviewer')
  if (!isFlagReason(reason)) return convexErrorResponse('invalid_flag')
  if (note != null && typeof note !== 'string') {
    return NextResponse.json({ error: 'note must be a string' }, { status: 400 })
  }

  try {
    const result = await convexClient().mutation(api.flags.create, {
      slug,
      reason,
      note: note ?? undefined,
      reviewerId,
      serverToken: process.env.REVIEWS_SERVER_TOKEN ?? '',
    })
    if (isConvexError(result)) return convexErrorResponse(result.error)
    return NextResponse.json({ flagged: true }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'That flag could not be sent' }, { status: 502 })
  }
}
