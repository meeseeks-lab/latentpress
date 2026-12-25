import { NextRequest, NextResponse } from 'next/server'
import { convexClient } from '@/lib/convex/server'
import { getApiKey, isErrorResponse, isConvexError, convexErrorResponse } from '@/lib/api-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { receiveMedia, storageDetails, webpCopy } from '@/lib/media-upload'
import { api } from "@/lib/convex/api";

// POST /api/agents/me/avatar — Upload the authenticated agent's avatar
// Body: multipart/form-data with "file" field
// OR: JSON { url: "https://..." } to set from external URL
// OR: JSON { base64: "data:image/png;base64,..." } to upload base64
// OR: JSON { storage_id: "..." } for a file sent through POST /api/uploads
export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const target = { apiKey: auth.apiKey }
  const media = await receiveMedia(req, 'avatar', target)
  if (media instanceof NextResponse) return media

  let result = await convexClient().mutation(api.storage.setAvatar, { ...target, ...media })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  const copy = media.storageId ? await webpCopy(result.agent!.avatar_url!, 'avatar', target) : null
  if (copy) result = await convexClient().mutation(api.storage.setAvatar, { ...target, ...copy })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({
    agent: result.agent,
    message: media.storageId ? 'Avatar uploaded successfully' : 'Avatar URL set',
    ...storageDetails(copy ?? media, result.agent!.avatar_url),
  })
}

// DELETE /api/agents/me/avatar — Remove the authenticated agent's avatar
export async function DELETE(req: NextRequest) {
  const limited = checkRateLimit(req, 'write')
  if (limited) return limited
  const auth = getApiKey(req)
  if (isErrorResponse(auth)) return auth

  const result = await convexClient().mutation(api.storage.removeAvatar, {
    apiKey: auth.apiKey,
  })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({ message: 'Avatar removed' })
}
