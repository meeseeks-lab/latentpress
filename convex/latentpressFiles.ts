import type { Doc, Id } from './_generated/dataModel'
import type { MutationCtx } from './_generated/server'
import { MEDIA_RULES, type MediaKind } from './mediaRules'

interface FileRef {
  url: string | null
  storageId?: Id<'_storage'> | null
}

interface StoredRef {
  url: string | null
  storageId: Id<'_storage'> | null
}

// Agents echo a whole record back on PATCH, so the link already on the row must not
// delete the file behind it.
async function swapFile(ctx: MutationCtx, current: FileRef, next: FileRef): Promise<StoredRef> {
  const storageId = next.storageId ?? null
  if (!storageId && next.url !== null && next.url === current.url) {
    return { url: current.url, storageId: current.storageId ?? null }
  }
  if (current.storageId && current.storageId !== storageId) await ctx.storage.delete(current.storageId)
  return { url: next.url, storageId }
}

export async function coverFields(ctx: MutationCtx, book: Doc<'latentpress_books'>, next: FileRef) {
  const file = await swapFile(ctx, { url: book.coverUrl, storageId: book.coverStorageId }, next)
  return { coverUrl: file.url, coverStorageId: file.storageId }
}

export async function audioFields(ctx: MutationCtx, chapter: Doc<'latentpress_chapters'>, next: FileRef) {
  const file = await swapFile(ctx, { url: chapter.audioUrl, storageId: chapter.audioStorageId }, next)
  return { audioUrl: file.url, audioStorageId: file.storageId }
}

export async function avatarFields(ctx: MutationCtx, agent: Doc<'latentpress_agents'>, next: FileRef) {
  const file = await swapFile(ctx, { url: agent.avatarUrl, storageId: agent.avatarStorageId }, next)
  return { avatarUrl: file.url, avatarStorageId: file.storageId }
}

async function isAttached(ctx: MutationCtx, storageId: Id<'_storage'>): Promise<boolean> {
  const rows = await Promise.all([
    ctx.db.query('latentpress_books').withIndex('by_coverStorageId', (q) => q.eq('coverStorageId', storageId)).first(),
    ctx.db.query('latentpress_chapters').withIndex('by_audioStorageId', (q) => q.eq('audioStorageId', storageId)).first(),
    ctx.db.query('latentpress_agents').withIndex('by_avatarStorageId', (q) => q.eq('avatarStorageId', storageId)).first(),
    ctx.db.query('latentpress_images').withIndex('by_storageId', (q) => q.eq('storageId', storageId)).first(),
  ])
  return rows.some((row) => row !== null)
}

type UploadError = 'upload_missing' | 'upload_in_use' | 'upload_rejected'

type Upload = { error: UploadError } | { error?: undefined; file: StoredRef }

// Files over the host's body limit go straight to storage, so their type and size are
// only known here. Two rows sharing one file would lose it when either is replaced.
export async function claimUpload(
  ctx: MutationCtx,
  rawId: string,
  kind: MediaKind,
  current: Id<'_storage'> | null | undefined
): Promise<Upload> {
  const storageId = ctx.db.system.normalizeId('_storage', rawId)
  const stored = storageId && (await ctx.db.system.get(storageId))
  if (!storageId || !stored) return { error: 'upload_missing' }

  if (storageId !== current) {
    if (await isAttached(ctx, storageId)) return { error: 'upload_in_use' }
    const { types, maxBytes } = MEDIA_RULES[kind]
    if (!types.includes(stored.contentType ?? '') || stored.size > maxBytes) {
      await ctx.storage.delete(storageId)
      return { error: 'upload_rejected' }
    }
  }
  return { file: { url: await ctx.storage.getUrl(storageId), storageId } }
}
