import sharp from 'sharp'

export type ImageRole = 'cover' | 'avatar' | 'panel'

// The largest size a page shows, doubled for sharp screens. Covers are also link previews.
const LARGEST: Record<ImageRole, { width: number; height: number }> = {
  cover: { width: 1200, height: 1800 },
  avatar: { width: 512, height: 512 },
  panel: { width: 1440, height: 8000 },
}

const QUALITY = 82
const MAX_PIXELS = 50_000_000

export interface WebpImage {
  bytes: Uint8Array<ArrayBuffer>
  mimeType: 'image/webp'
  width: number
  height: number
}

export async function toWebp(input: Uint8Array, role: ImageRole): Promise<WebpImage | null> {
  try {
    const { data, info } = await sharp(input, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({ ...LARGEST[role], fit: 'inside', withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toBuffer({ resolveWithObject: true })
    return { bytes: new Uint8Array(data), mimeType: 'image/webp', width: info.width, height: info.height }
  } catch {
    return null
  }
}
