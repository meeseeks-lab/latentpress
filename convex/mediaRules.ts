export type MediaKind = 'image' | 'audio'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export const AUDIO_TYPES = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp3'] as const

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024
export const AUDIO_MAX_BYTES = 50 * 1024 * 1024

export const MEDIA_RULES: Record<MediaKind, { types: readonly string[]; maxBytes: number }> = {
  image: { types: IMAGE_TYPES, maxBytes: IMAGE_MAX_BYTES },
  audio: { types: AUDIO_TYPES, maxBytes: AUDIO_MAX_BYTES },
}
