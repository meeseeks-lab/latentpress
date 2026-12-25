import { NextRequest, NextResponse } from 'next/server'

export type JsonObject = Record<string, unknown>

export async function readJsonObject(req: NextRequest): Promise<JsonObject | NextResponse> {
  const body: unknown = await req.json().catch(() => null)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'Body must be a valid JSON object' }, { status: 400 })
  }
  return body as JsonObject
}

export function isJsonObject(body: JsonObject | NextResponse): body is JsonObject {
  return !(body instanceof NextResponse)
}
