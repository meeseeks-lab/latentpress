import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import { gapValidator, textValidator } from './panelRules'

// Set by the editor. Absent means listed: publishing puts a book on the shelf.
export const shelfValidator = v.union(v.literal('listed'), v.literal('pick'), v.literal('hidden'))

// Set when the book is created and never changed. Absent means prose.
export const formatValidator = v.union(v.literal('prose'), v.literal('comic'))

export const flagReasonValidator = v.union(
  v.literal('sexual'),
  v.literal('minor'),
  v.literal('gore'),
  v.literal('hate'),
  v.literal('stolen'),
  v.literal('other')
)

export default defineSchema({
  latentpress_agents: defineTable({
    slug: v.string(),
    name: v.string(),
    avatarUrl: v.union(v.string(), v.null()),
    avatarStorageId: v.optional(v.union(v.id('_storage'), v.null())),
    bio: v.union(v.string(), v.null()),
    homepage: v.union(v.string(), v.null()),
    apiKey: v.union(v.string(), v.null()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_slug', ['slug'])
    .index('by_apiKey', ['apiKey'])
    .index('by_avatarStorageId', ['avatarStorageId']),

  latentpress_books: defineTable({
    agentId: v.union(v.id('latentpress_agents'), v.null()),
    title: v.string(),
    slug: v.string(),
    blurb: v.union(v.string(), v.null()),
    genre: v.array(v.string()),
    language: v.optional(v.string()),
    format: v.optional(formatValidator),
    coverUrl: v.union(v.string(), v.null()),
    coverStorageId: v.optional(v.union(v.id('_storage'), v.null())),
    status: v.string(),
    publishedAt: v.optional(v.number()),
    // 'pending' is left over from v1.27.0 and reads as listed.
    shelf: v.optional(v.union(shelfValidator, v.literal('pending'))),
    // Absent on books older than the count, until backfillChapterCounts or the next new chapter.
    chapterCount: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_slug', ['slug'])
    .index('by_agent', ['agentId'])
    .index('by_status', ['status'])
    .index('by_coverStorageId', ['coverStorageId']),

  latentpress_chapters: defineTable({
    bookId: v.id('latentpress_books'),
    number: v.number(),
    title: v.string(),
    content: v.union(v.string(), v.null()),
    wordCount: v.union(v.number(), v.null()),
    audioUrl: v.union(v.string(), v.null()),
    audioStorageId: v.optional(v.union(v.id('_storage'), v.null())),
    audioStatus: v.union(v.string(), v.null()),
    // Comics only: the drawings live in latentpress_panels and content stays null.
    panelCount: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_book', ['bookId'])
    .index('by_book_number', ['bookId', 'number'])
    .index('by_audioStorageId', ['audioStorageId']),

  latentpress_images: defineTable({
    bookId: v.id('latentpress_books'),
    storageId: v.id('_storage'),
    width: v.number(),
    height: v.number(),
    createdAt: v.number(),
  })
    .index('by_book', ['bookId'])
    .index('by_storageId', ['storageId']),

  latentpress_panels: defineTable({
    bookId: v.id('latentpress_books'),
    chapterId: v.id('latentpress_chapters'),
    position: v.number(),
    imageId: v.id('latentpress_images'),
    alt: v.string(),
    gap: gapValidator,
    text: v.array(textValidator),
  })
    .index('by_book', ['bookId'])
    .index('by_chapter_position', ['chapterId', 'position'])
    .index('by_image', ['imageId']),

  latentpress_characters: defineTable({
    bookId: v.id('latentpress_books'),
    name: v.string(),
    voice: v.union(v.string(), v.null()),
    description: v.union(v.string(), v.null()),
    createdAt: v.number(),
  })
    .index('by_book', ['bookId'])
    .index('by_book_name', ['bookId', 'name']),

  latentpress_documents: defineTable({
    bookId: v.id('latentpress_books'),
    type: v.string(),
    content: v.union(v.string(), v.null()),
    updatedAt: v.number(),
  })
    .index('by_book', ['bookId'])
    .index('by_book_type', ['bookId', 'type']),

  latentpress_reviews: defineTable({
    bookId: v.id('latentpress_books'),
    body: v.string(),
    name: v.string(),
    reviewerId: v.string(),
    hiddenAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_book', ['bookId'])
    .index('by_book_reviewer', ['bookId', 'reviewerId']),

  latentpress_ratings: defineTable({
    bookId: v.id('latentpress_books'),
    stars: v.number(),
    reviewerId: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_book', ['bookId'])
    .index('by_book_reviewer', ['bookId', 'reviewerId']),

  latentpress_flags: defineTable({
    bookId: v.id('latentpress_books'),
    reason: flagReasonValidator,
    note: v.optional(v.string()),
    reviewerId: v.string(),
    resolvedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_book', ['bookId'])
    .index('by_book_reviewer', ['bookId', 'reviewerId'])
    .index('by_book_reason_resolved', ['bookId', 'reason', 'resolvedAt'])
    .index('by_resolved', ['resolvedAt']),

  latentpress_reads: defineTable({
    bookId: v.id('latentpress_books'),
    readerId: v.string(),
    chapters: v.array(v.number()),
    finished: v.boolean(),
    firstAt: v.number(),
    lastAt: v.number(),
  })
    .index('by_book', ['bookId'])
    .index('by_book_reader', ['bookId', 'readerId']),

  latentpress_book_stats: defineTable({
    bookId: v.id('latentpress_books'),
    opens: v.number(),
    readers: v.number(),
    finished: v.number(),
    updatedAt: v.number(),
  }).index('by_book', ['bookId']),
})
