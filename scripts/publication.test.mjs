import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPublication, isOnShelf, shelfOnPublish } from '../convex/latentpressLib.ts';

async function check(content, numbers, status = 'draft', text = 'Text') {
  const book = { _id: 'book', status };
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
              return { collect: () => numbers.map(number => ({ number, content: text })) };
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
  const { chapters, ...result } = await checkPublication(ctx, book);
  return chapters ? { count: chapters.length } : result;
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

test('complete plans can be unordered, and old published books can be replayed', async () => {
  assert.deepEqual(await check('# Status\r\n- total_chapters: 3 # plan\r\n', [3, 1, 2]), { count: 3 });
  assert.deepEqual(await check('total_chapters: 1', [1]), { count: 1 });
  assert.deepEqual(await check(undefined, [1], 'published'), { count: 1 });
});

const FRESH = 'reader: fresh\n\nChapter 1: Opens.\n- [x] "a" Wrong sum. Fixed: added it up.\n\n## Chapter 2: Closes.';

async function shelve(content, { book = { status: 'draft' }, savedAt = 10, chapters = [1, 2] } = {}) {
  const ctx = {
    db: {
      query(table) {
        assert.equal(table, 'latentpress_documents');
        return {
          withIndex(name, filter) {
            const keys = {};
            filter({ eq(field, value) { keys[field] = value; return this; } });
            assert.deepEqual([name, keys], ['by_book_type', { bookId: 'book', type: 'first_reader' }]);
            return { unique: () => content === undefined ? null : { content, updatedAt: savedAt } };
          },
        };
      },
    },
  };
  return shelfOnPublish(ctx, { _id: 'book', ...book }, chapters.map(number => ({ number, updatedAt: 5 })));
}

test('a book reaches the shelf once a fresh reader has no open notes', async () => {
  assert.deepEqual(await shelve(FRESH), { shelf: 'listed', problems: [] });
  assert.equal((await shelve(FRESH, { book: { status: 'published', shelf: 'pending' } })).shelf, 'listed');
});

test('missing, self-written, partial, open or outdated notes leave the book pending', async () => {
  const cases = [
    [undefined, {}, /no first reader/],
    ['', {}, /no first reader/],
    [FRESH.replace('fresh', 'self'), {}, /reader: fresh/],
    [FRESH, { chapters: [1, 2, 3] }, /chapter 3$/],
    [FRESH.replace('Chapter 2: Closes.', 'Chapter 2:'), {}, /chapter 2$/],
    [FRESH.replace('[x]', '[ ]'), {}, /1 note is still open/],
    [FRESH, { savedAt: 4 }, /changed after the notes/],
  ];
  for (const [content, options, expected] of cases) {
    const { shelf, problems } = await shelve(content, options);
    assert.equal(shelf, 'pending');
    assert.match(problems.join('; '), expected);
  }
});

test('republishing never moves a listed, picked or hidden book, including books from before the shelf', async () => {
  for (const [shelf, expected] of [[undefined, 'listed'], ['listed', 'listed'], ['pick', 'pick'], ['hidden', 'hidden']]) {
    const book = { status: 'published', shelf };
    assert.deepEqual(await shelve(undefined, { book }), { shelf: expected, problems: [] });
  }
  assert.deepEqual(
    [{ status: 'draft' }, { status: 'published' }, ...['pending', 'listed', 'pick', 'hidden'].map(shelf => ({ status: 'published', shelf }))].map(isOnShelf),
    [false, true, false, true, true, false],
  );
});
