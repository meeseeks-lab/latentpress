import type { Doc, Id } from './_generated/dataModel'
import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Gap, PanelInput, PanelText } from './panelRules'

export interface PanelView {
  image: Id<'latentpress_images'>
  url: string | null
  width: number
  height: number
  alt: string
  gap: Gap
  text: PanelText[]
}

export async function panelsOf(ctx: QueryCtx, chapterId: Id<'latentpress_chapters'>): Promise<PanelView[]> {
  const rows = await ctx.db
    .query('latentpress_panels')
    .withIndex('by_chapter_position', (q) => q.eq('chapterId', chapterId))
    .collect()
  return await Promise.all(
    rows.map(async ({ imageId, alt, gap, text }) => {
      const image = await ctx.db.get(imageId)
      return {
        image: imageId,
        url: image ? await ctx.storage.getUrl(image.storageId) : null,
        width: image?.width ?? 0,
        height: image?.height ?? 0,
        alt,
        gap,
        text,
      }
    })
  )
}

export async function findImages(
  ctx: QueryCtx,
  bookId: Id<'latentpress_books'>,
  panels: PanelInput[]
): Promise<{ ids: Id<'latentpress_images'>[]; unknown: string[] }> {
  const found = await Promise.all(
    panels.map(async ({ image }) => {
      const id = ctx.db.normalizeId('latentpress_images', image)
      const row = id && (await ctx.db.get(id))
      return row && row.bookId === bookId ? row._id : null
    })
  )
  const unknown = panels.filter((_, i) => found[i] === null).map((panel) => panel.image)
  return { ids: found.filter((id) => id !== null), unknown: [...new Set(unknown)] }
}

export async function deleteImage(ctx: MutationCtx, image: Doc<'latentpress_images'>): Promise<void> {
  await ctx.storage.delete(image.storageId)
  await ctx.db.delete(image._id)
}

// The same picture can stand in several panels, so it goes only when the last one lets go.
async function deleteUnused(ctx: MutationCtx, imageIds: Set<Id<'latentpress_images'>>): Promise<void> {
  for (const imageId of imageIds) {
    const panel = await ctx.db
      .query('latentpress_panels')
      .withIndex('by_image', (q) => q.eq('imageId', imageId))
      .first()
    const image = panel ? null : await ctx.db.get(imageId)
    if (image) await deleteImage(ctx, image)
  }
}

export async function replacePanels(
  ctx: MutationCtx,
  chapter: { _id: Id<'latentpress_chapters'>; bookId: Id<'latentpress_books'> },
  panels: PanelInput[],
  imageIds: Id<'latentpress_images'>[]
): Promise<void> {
  const old = await ctx.db
    .query('latentpress_panels')
    .withIndex('by_chapter_position', (q) => q.eq('chapterId', chapter._id))
    .collect()
  for (const row of old) await ctx.db.delete(row._id)
  for (const [position, { alt, gap, text }] of panels.entries()) {
    await ctx.db.insert('latentpress_panels', {
      bookId: chapter.bookId,
      chapterId: chapter._id,
      position,
      imageId: imageIds[position],
      alt,
      gap,
      text,
    })
  }
  await deleteUnused(ctx, new Set(old.map((row) => row.imageId)))
}
