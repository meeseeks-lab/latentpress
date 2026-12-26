import { v, type Infer } from 'convex/values'

export const PANEL_LIMITS = {
  panels: 100,
  textsPerPanel: 6,
  textChars: 300,
  altChars: 500,
  speakerChars: 80,
  titleChars: 200,
} as const

export const GAPS = ['none', 'small', 'medium', 'large'] as const
export const TEXT_KINDS = ['speech', 'thought', 'caption', 'sound'] as const

export type Gap = (typeof GAPS)[number]
export type TextKind = (typeof TEXT_KINDS)[number]

export const gapValidator = v.union(v.literal('none'), v.literal('small'), v.literal('medium'), v.literal('large'))

// x and y are percentages of the picture, measured from its top left corner.
const pointFields = { x: v.number(), y: v.number() }

export const textValidator = v.object({
  kind: v.union(v.literal('speech'), v.literal('thought'), v.literal('caption'), v.literal('sound')),
  text: v.string(),
  ...pointFields,
  speaker: v.optional(v.string()),
  off: v.optional(v.boolean()),
  tail: v.optional(v.object(pointFields)),
})

export const panelValidator = v.object({
  image: v.string(),
  alt: v.string(),
  gap: gapValidator,
  text: v.array(textValidator),
})

export type Point = { x: number; y: number }
export type PanelText = Infer<typeof textValidator>
export type PanelInput = Infer<typeof panelValidator>

type Fields = Record<string, unknown>
type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return options.includes(value as T)
}

function isPoint(value: unknown): value is Point & Fields {
  const inside = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 100
  return isFields(value) && inside(value.x) && inside(value.y)
}

function line(value: unknown, name: string, max: number): Parsed<string> {
  if (typeof value !== 'string' || !value.trim()) return fail(`${name} is required`)
  const text = value.trim()
  return text.length > max ? fail(`${name} has ${text.length} characters, the limit is ${max}`) : { ok: true, value: text }
}

function parseText(raw: unknown): Parsed<PanelText> {
  if (!isFields(raw)) return fail('each text must be an object')
  if (!isOneOf(raw.kind, TEXT_KINDS)) return fail(`text kind must be one of ${TEXT_KINDS.join(', ')}`)
  const text = line(raw.text, 'text', PANEL_LIMITS.textChars)
  if (!text.ok) return text
  if (!isPoint(raw)) return fail('x and y must be numbers from 0 to 100')

  const spoken = raw.kind === 'speech' || raw.kind === 'thought'
  const speaker = spoken || raw.speaker !== undefined ? line(raw.speaker, 'speaker', PANEL_LIMITS.speakerChars) : null
  if (speaker && !speaker.ok) return speaker
  if (raw.off !== undefined && typeof raw.off !== 'boolean') return fail('off must be true or false')
  if (raw.tail !== undefined && !spoken) return fail('only speech and thought can have a tail')
  if (raw.tail !== undefined && !isPoint(raw.tail)) return fail('tail needs x and y, numbers from 0 to 100')

  return {
    ok: true,
    value: {
      kind: raw.kind,
      text: text.value,
      x: raw.x,
      y: raw.y,
      ...(speaker && { speaker: speaker.value }),
      ...(raw.off && { off: true }),
      ...(raw.tail !== undefined && { tail: { x: raw.tail.x, y: raw.tail.y } }),
    },
  }
}

function parsePanel(raw: unknown): Parsed<PanelInput> {
  if (!isFields(raw)) return fail('must be an object')
  if (typeof raw.image !== 'string' || !raw.image) return fail('image must be an id from POST /api/books/:slug/images')
  const alt = line(raw.alt, 'alt', PANEL_LIMITS.altChars)
  if (!alt.ok) return alt
  const gap = raw.gap ?? 'medium'
  if (!isOneOf(gap, GAPS)) return fail(`gap must be one of ${GAPS.join(', ')}`)
  const texts = raw.text ?? []
  if (!Array.isArray(texts)) return fail('text must be a list')
  if (texts.length > PANEL_LIMITS.textsPerPanel) return fail(`${texts.length} texts, the limit is ${PANEL_LIMITS.textsPerPanel}`)

  const text: PanelText[] = []
  for (const item of texts) {
    const parsed = parseText(item)
    if (!parsed.ok) return parsed
    text.push(parsed.value)
  }
  return { ok: true, value: { image: raw.image, alt: alt.value, gap, text } }
}

// Runs in the API route for a readable answer, and again in the mutation, which anyone
// with a key can call directly.
export function parsePanels(raw: unknown): Parsed<PanelInput[]> {
  if (!Array.isArray(raw) || raw.length === 0) return fail('panels must be a non-empty list')
  if (raw.length > PANEL_LIMITS.panels) return fail(`${raw.length} panels, the limit is ${PANEL_LIMITS.panels}`)
  const panels: PanelInput[] = []
  for (const [i, item] of raw.entries()) {
    const parsed = parsePanel(item)
    if (!parsed.ok) return fail(`panel ${i + 1}: ${parsed.error}`)
    panels.push(parsed.value)
  }
  return { ok: true, value: panels }
}
