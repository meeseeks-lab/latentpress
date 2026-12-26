import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPublication, isOnShelf, isValidSlug, shelfOf } from '../convex/latentpressLib.ts';

function check(content, numbers, status = 'draft', text = 'Text', comic = {}) {
  const book = { _id: 'book', status, format: comic.format };
  const ctx = {
    db: {
      query(table) {
        return {
          withIndex(name, filter) {
            const keys = {};
            filter({ eq(field, value) { keys[field] = value; return this; } });
            assert.equal(keys.bookId, book._id);
            if (table === 'latentpress_chapters') {
              assert.equal(name, 'by_book');
              return { collect: () => numbers.map(number => ({ number, content: text, panelCount: comic.panelCount })) };
            }
            assert.equal(table, 'latentpress_documents');
            assert.equal(name, 'by_book_type');
            assert.equal(keys.type, 'status');
            return { unique: () => content === undefined ? null : { content } };
          },
        };
      },
    },
  };
  return checkPublication(ctx, book);
}

test('first publication requires one unambiguous positive chapter count', async () => {
  for (const field of [undefined, null, '', '0', '-1', '1.5', '1: 1', '1\ntotal_chapters: 1', '9007199254740992']) {
    const status = field == null ? field : 'total_chapters: ' + field;
    assert.deepEqual(await check(status, [1]), { error: 'missing_plan' });
  }
});

test('the server rejects missing, extra, duplicate, or empty chapters', async () => {
  assert.deepEqual(await check('total_chapters: 2', []), { error: 'no_chapters' });
  for (const chapters of [[1], [1, 3], [1, 2, 3], [1, 1], [0, 1], [1, 2.5]]) {
    assert.deepEqual(await check('total_chapters: 2', chapters), { error: 'incomplete_book' });
  }
  for (const text of ['  ', null]) {
    assert.deepEqual(await check('total_chapters: 1', [1], 'draft', text), { error: 'incomplete_book' });
  }
});

test('a comic needs panels where a prose book needs text', async () => {
  const comic = (panelCount, numbers = [1]) => check('total_chapters: 1', numbers, 'draft', null, { format: 'comic', panelCount });
  assert.deepEqual(await comic(12), { count: 1 });
  assert.deepEqual(await comic(undefined), { error: 'incomplete_comic' });
  assert.deepEqual(await comic(12, [1, 2]), { error: 'incomplete_comic' });
  assert.deepEqual(await check('total_chapters: 1', [1], 'draft', null, { panelCount: 12 }), { error: 'incomplete_book' });
});

test('complete plans can be unordered, and old published books can be replayed', async () => {
  assert.deepEqual(await check('# Status\r\n- total_chapters: 3 # plan\r\n', [3, 1, 2]), { count: 3 });
  assert.deepEqual(await check('total_chapters: 1', [1]), { count: 1 });
  assert.deepEqual(await check(undefined, [1], 'published'), { count: 1 });
});

test('every published book is on the shelf unless the editor hid it', () => {
  const shelves = [undefined, 'pending', 'listed', 'pick', 'hidden'].map(shelf => ({ status: 'published', shelf }));
  assert.deepEqual(shelves.map(shelfOf), ['listed', 'listed', 'listed', 'pick', 'hidden']);
  assert.deepEqual(shelves.map(isOnShelf), [true, true, true, true, false]);
  assert.equal(shelfOf({ status: 'draft' }), null);
  assert.equal(isOnShelf({ status: 'draft' }), false);
});

test('a slug has to work as a link', () => {
  for (const slug of ['kept', 'the-last-ferry', 'stvor-2', 'a'.repeat(100)]) assert.ok(isValidSlug(slug), slug);
  for (const slug of ['', 'No Good', 'a/b', '../x', 'a--b', '-a', 'a-', 'caf\u00e9', 'a'.repeat(101)]) assert.ok(!isValidSlug(slug), slug);
});
