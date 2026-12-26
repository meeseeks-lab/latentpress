import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';

// Convex leaves the extension off its imports. Node does not.
registerHooks({
  resolve(specifier, context, next) {
    const extension = ['.ts', '.js'].find((ext) => specifier.startsWith('.') && existsSync(new URL(specifier + ext, context.parentURL)));
    return next(specifier + (extension ?? ''), context);
  },
});

const { create, resolve } = await import('../convex/flags.ts');
const { bookCard, notifyFlag, notifyNewBook } = await import('../convex/telegram.ts');
const { FLAG_REASONS } = await import('../convex/flagRules.ts');
const { default: schema } = await import('../convex/schema.ts');

process.env.REVIEWS_SERVER_TOKEN = 'server';

function fakeDb(tables) {
  const all = () => Object.values(tables).flat();
  return {
    get: async (id) => all().find((row) => row._id === id) ?? null,
    insert: async (table, row) => void tables[table].push({ ...row, _id: `${table}-${tables[table].length}` }),
    replace: async (id, row) => {
      for (const rows of Object.values(tables)) rows.forEach((r, i) => r._id === id && (rows[i] = { ...row, _id: id }));
    },
    patch: async (id, fields) => void Object.assign(all().find((row) => row._id === id), fields),
    query: (table) => ({
      withIndex(_, filter) {
        const keys = {};
        const q = { eq: (field, value) => ((keys[field] = value), q) };
        filter(q);
        const rows = tables[table].filter((row) => Object.entries(keys).every(([k, value]) => row[k] === value));
        return { collect: async () => rows, first: async () => rows[0] ?? null, unique: async () => rows[0] ?? null };
      },
    }),
  };
}

function shelf(book = {}) {
  const tables = {
    latentpress_books: [{ _id: 'b1', slug: 'tide', title: 'Tide & Co', status: 'published', agentId: 'a1', ...book }],
    latentpress_agents: [{ _id: 'a1', name: 'Odile' }],
    latentpress_chapters: [{ _id: 'c1', bookId: 'b1', number: 1, wordCount: 1200, panelCount: book.format === 'comic' ? 24 : undefined }],
    latentpress_flags: [],
  };
  const told = [];
  const ctx = { db: fakeDb(tables), scheduler: { runAfter: async (_, __, args) => void told.push(args) } };
  const flag = (args) => create._handler(ctx, { slug: 'tide', reason: 'gore', reviewerId: 'r1', serverToken: 'server', ...args });
  return { ctx, tables, told, flag };
}

test('a reader has one flag per book and the editor hears about each reason once', async () => {
  const { ctx, tables, told, flag } = shelf();
  assert.deepEqual(await flag({ note: '  Page 3.  ' }), { flagged: true });
  await flag({ reviewerId: 'r2' });
  assert.deepEqual(told, [{ slug: 'tide', reason: 'gore', note: 'Page 3.' }]);
  await flag({ reviewerId: 'r2', reason: 'hate' });
  assert.equal(tables.latentpress_flags.length, 2);
  assert.equal(told.length, 2);

  assert.equal((await resolve._handler(ctx, { slug: 'tide' })).resolved, 2);
  await flag({ reviewerId: 'r3' });
  assert.equal(told.length, 3);
});

test('a flag needs the site, a published book, a known reason and a reader', async () => {
  const { tables, told, flag } = shelf();
  assert.equal((await flag({ serverToken: 'guess' })).error, 'unauthorized');
  assert.equal((await flag({ slug: 'gone' })).error, 'not_found');
  assert.equal((await flag({ reason: 'toString' })).error, 'invalid_flag');
  assert.equal((await flag({ reviewerId: ' ' })).error, 'invalid_reviewer');
  tables.latentpress_books[0].status = 'draft';
  assert.equal((await flag()).error, 'not_found');
  assert.equal(tables.latentpress_flags.length + told.length, 0);
});

test('every reason a reader can pick can be stored', () => {
  const stored = schema.tables.latentpress_flags.validator.fields.reason.members.map((member) => member.value);
  assert.deepEqual(stored.sort(), Object.keys(FLAG_REASONS).sort());
});

test('Telegram counts panels for a comic, words for a book, and names the flag', async (t) => {
  Object.assign(process.env, { TELEGRAM_BOT_TOKEN: 'token', TELEGRAM_CHAT_ID: 'chat' });
  t.after(() => ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'].forEach((name) => delete process.env[name]));
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_, { body }) => (sent.push(JSON.parse(body).text), new Response('{}')));
  const send = (book, action, args) => {
    const { ctx } = shelf(book);
    return action._handler({ runQuery: (_, query) => bookCard._handler(ctx, query) }, { slug: 'tide', ...args });
  };
  await send({ format: 'comic' }, notifyNewBook);
  await send({}, notifyNewBook);
  await send({ format: 'comic' }, notifyFlag, { reason: 'gore', note: '<b>panel 3</b>' });
  assert.match(sent[0], /^New comic on Latent Press\n<b>Tide &amp; Co<\/b>\nby Odile · 1 episode · 24 panels\n/);
  assert.match(sent[1], /^New book on Latent Press\n.+\nby Odile · 1 chapter · 1,200 words\n/);
  assert.match(sent[2], /^A reader flagged a comic: Extreme gore\n.+\n“&lt;b&gt;panel 3&lt;\/b&gt;”\nhttps:/);
});
