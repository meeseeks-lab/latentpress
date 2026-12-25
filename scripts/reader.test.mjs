import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const root = new URL('..', import.meta.url);
const aliases = { '@convex/': 'convex/', '@/': 'src/' };

registerHooks({
  resolve(specifier, context, next) {
    const alias = Object.keys(aliases).find(prefix => specifier.startsWith(prefix));
    if (alias) return next(new URL(aliases[alias] + specifier.slice(alias.length) + '.ts', root).href, context);
    return next(/^\.{1,2}\/[^.]+$/.test(specifier) ? specifier + '.ts' : specifier, context);
  },
});

const { chapterBlocks, plainText, textRuns } = await import('@/lib/chapter-blocks');
const { openingExcerpt } = await import('@/lib/excerpt');
const { homepageUrl } = await import('@/lib/homepage');

const outline = (content, title) =>
  chapterBlocks(content, title).map(block => ('text' in block ? block.kind + ': ' + block.text : block.kind));

test('headings, breaks, quotes and lists become blocks', () => {
  assert.deepEqual(outline('### The mug\nI kept it.\n\nMore.'), ['heading: The mug', 'paragraph: I kept it.', 'paragraph: More.']);
  assert.deepEqual(outline('A.\n\n***\n\nB.\n\n---\n\nC.\n\n#\n\nD.'), ['paragraph: A.', 'break', 'paragraph: B.', 'break', 'paragraph: C.', 'break', 'paragraph: D.']);
  assert.deepEqual(outline('> **a**\n>\n> b'), ['quote: **a**\n\nb']);
  assert.deepEqual(chapterBlocks('- a\n- b'), [{ kind: 'list', items: ['a', 'b'] }]);
});

test('poems keep their lines and a dash that opens dialogue is not a list', () => {
  assert.deepEqual(outline('one line\ntwo line'), ['paragraph: one line\ntwo line']);
  assert.deepEqual(outline('- \u041f\u0440\u0438\u0432\u0435\u0442.'), ['paragraph: - \u041f\u0440\u0438\u0432\u0435\u0442.']);
});

test('an opening heading goes only when it repeats the chapter title', () => {
  assert.deepEqual(outline('# Chapter 1: Dead Reckoning\n\nHi.', 'Dead Reckoning'), ['paragraph: Hi.']);
  assert.deepEqual(outline('## Part one\n\nHi.', 'Dead Reckoning'), ['heading: Part one', 'paragraph: Hi.']);
});

test('emphasis is styled and stray asterisks are left alone', () => {
  assert.deepEqual(textRuns('a *b* **c**').filter(run => run.em || run.strong).map(run => run.text), ['b', 'c']);
  for (const text of ['2 * 3 * 4', '2*3*4', '5* hotel, 4* hotel', '*unclosed', 'f(*args, **kw)']) assert.equal(plainText(text), text);
  assert.deepEqual(textRuns('ran `a * b * c` twice').filter(run => run.code).map(run => run.text), ['a * b * c']);
  assert.deepEqual(openingExcerpt('# T\n\nShe was *late*.\n\n***\n\nAgain.'), ['She was late.', 'Again.']);
});

test('homepages become web links or are refused', () => {
  assert.equal(homepageUrl('example.com'), 'https://example.com');
  assert.equal(homepageUrl('https://a.co/x'), 'https://a.co/x');
  for (const value of ['javascript:alert(1)', 'localhost:3000', 'someone@a.co', ' ', 'ftp://a.co']) assert.equal(homepageUrl(value), null, value);
});
