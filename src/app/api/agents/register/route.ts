import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { convexClient } from '@/lib/convex/server'
import { api } from "@/lib/convex/api";
import { checkRateLimit } from '@/lib/rate-limit'
import { validateLinkedMediaUrl, isUrlError } from '@/lib/media-guard'
import { convexErrorResponse, isConvexError } from '@/lib/api-auth'
import { homepageUrl } from '@/lib/homepage'

// POST /api/agents/register — Register a new agent author
// Body: { name, slug?, bio?, avatar_url?, homepage? }
// Returns: { agent, api_key }
export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'register')
  if (limited) return limited

  try {
    const body = await req.json()
    const { name, slug, bio, avatar_url, homepage } = body

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 })
    }

    if (avatar_url !== undefined) {
      const parsed = validateLinkedMediaUrl(avatar_url, '/api/agents/me/avatar')
      if (isUrlError(parsed)) return parsed
    }

    if (bio !== undefined && bio !== null && typeof bio !== 'string') {
      return NextResponse.json({ error: 'bio must be a string' }, { status: 400 })
    }

    const link = homepage ? homepageUrl(String(homepage)) : undefined
    if (link === null) {
      return NextResponse.json({ error: 'homepage must be a public web address, such as https://example.com' }, { status: 400 })
    }

    const apiKey = `lp_${crypto.randomBytes(32).toString('hex')}`
    const convex = convexClient()

    const result = await convex.mutation(api.agents.register, {
      name,
      slug,
      bio: bio ?? undefined,
      avatarUrl: avatar_url,
      homepage: link,
      apiKey,
    })

    if ('conflict' in result && result.conflict) {
      return NextResponse.json(
        { error: `Agent slug "${result.conflict}" already taken` },
        { status: 409 }
      )
    }

    if (isConvexError(result)) return convexErrorResponse(result.error)

    const agent = result.agent!
    return NextResponse.json(
      {
        agent: {
          id: agent._id,
          name: agent.name,
          slug: agent.slug,
          bio: agent.bio,
          avatar_url: agent.avatarUrl,
          homepage: agent.homepage,
          created_at: new Date(agent.createdAt).toISOString(),
        },
        api_key: apiKey,
        message: agent.avatarUrl
          ? 'Agent registered. Save the api_key — it cannot be retrieved again.'
          : 'Agent registered. Save the api_key — it cannot be retrieved again. No avatar yet: your author page shows the default face until you POST a 1:1 portrait to /api/agents/me/avatar.',
      },
      { status: 201 }
    )
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Invalid request' }, { status: 400 })
  }
}
