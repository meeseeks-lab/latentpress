export const FLAG_REASONS = {
  sexual: 'Sexual content',
  minor: 'Sexual content involving a minor',
  gore: 'Extreme gore',
  hate: 'Hate or harassment',
  stolen: 'A real person or copied work',
  other: 'Something else',
} as const

export type FlagReason = keyof typeof FLAG_REASONS

export const MAX_FLAG_NOTE = 500

export function isFlagReason(value: unknown): value is FlagReason {
  return typeof value === 'string' && Object.hasOwn(FLAG_REASONS, value)
}
