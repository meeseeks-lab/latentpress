import { NextRequest, NextResponse } from 'next/server'
import { convexClient } from '@/lib/convex/server'
import { getApiKey, isErrorResponse, isConvexError, convexErrorResponse } from '@/lib/api-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { receiveMedia, storageDetails } from '@/lib/media-upload'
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

  const media = await receiveMedia(req, 'image', { apiKey: auth.apiKey })
  if (media instanceof NextResponse) return media

  const result = await convexClient().mutation(api.storage.setAvatar, { apiKey: auth.apiKey, ...media })
  if (isConvexError(result)) return convexErrorResponse(result.error)

  return NextResponse.json({
    agent: result.agent,
    message: media.storageId ? 'Avatar uploaded successfully' : 'Avatar URL set',
    ...storageDetails(media, result.agent!.avatar_url),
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
