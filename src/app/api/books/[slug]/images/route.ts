import { NextRequest, NextResponse } from 'next/server'
import { convexClient } from '@/lib/convex/server'
import { getApiKey, isErrorResponse, isConvexError, convexErrorResponse } from '@/lib/api-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { receivePanel } from '@/lib/media-upload'
import { api } from "@/lib/convex/api";

type RouteContext = { params: Promise<{ slug: string }> }

// POST /api/books/[slug]/images — Store one picture for a comic
// Body: multipart/form-data with "file" field
// OR: JSON { base64: "data:image/png;base64,..." }
// OR: JSON { storage_id: "..." } for a file sent through POST /api/uploads
export async function POST(req: NextRequest, context: RouteContext) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const { slug } = await context.params
  const target = { apiKey: auth.apiKey, slug }
  const picture = await receivePanel(req, target)
  if (picture instanceof NextResponse) return picture

  const result = await convexClient().mutation(api.panels.addImage, { ...target, ...picture })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({ image: result.image }, { status: 201 })
}
