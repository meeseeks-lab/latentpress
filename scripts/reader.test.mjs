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
const { parsePanels, PANEL_LIMITS } = await import('@convex/panelRules');
const { GAP_WIDTHS, tailOf, textBox } = await import('@/lib/comic-layout');
const { resumeHref } = await import('@/lib/reading-spot');
const { default: proof } = await import('../skill/latent-press-comics/scripts/lettering.js');
const { shelvesOf } = await import('@/lib/genre-shelves');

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

const speech = { kind: 'speech', speaker: 'Odile', text: 'This is not my knot.', x: 28, y: 14, tail: { x: 40, y: 31 } };
const panel = { image: 'a', alt: 'A woman lifts a bag.', gap: 'none', text: [speech] };

test('panels are kept as sent, with a medium gap and no lettering by default', () => {
  assert.deepEqual(parsePanels([panel]).value, [panel]);
  assert.deepEqual(parsePanels([{ image: 'a', alt: ' b ' }]).value, [{ image: 'a', alt: 'b', gap: 'medium', text: [] }]);
});

test('a broken panel is refused by number', () => {
  const lettered = change => [panel, { ...panel, text: [{ ...speech, ...change }] }];
  const broken = [
    [[], /non-empty list/],
    [Array(PANEL_LIMITS.panels + 1).fill(panel), /the limit is 100/],
    [[panel, { ...panel, alt: '' }], /^panel 2: alt is required/],
    [[panel, { ...panel, gap: 'huge' }], /^panel 2: gap must be/],
    [[panel, null], /^panel 2: must be an object/],
    [lettered({ kind: 'shout' }), /^panel 2: text kind/],
    [lettered({ speaker: undefined }), /^panel 2: speaker is required/],
    [lettered({ text: 'a'.repeat(PANEL_LIMITS.textChars + 1) }), /the limit is 300/],
    [lettered({ x: NaN }), /from 0 to 100/],
    [lettered({ tail: { x: 1, y: 101 } }), /tail needs/],
    [lettered({ kind: 'sound' }), /can have a tail/],
  ];
  for (const [panels, message] of broken) assert.match(parsePanels(panels).error, message);
});

test('a balloon stays inside the picture and its tail ends where it should', () => {
  for (const x of [0, 5, 50, 95, 100]) {
    const { left, maxWidth } = textBox({ ...speech, x });
    assert.ok(left - maxWidth / 2 >= 0 && left + maxWidth / 2 <= 100, `x ${x}`);
  }
  assert.match(tailOf(speech, 1.5).path, / 40 46\.5 /);
  assert.equal(tailOf({ ...speech, kind: 'thought' }, 1).dots.length, 3);
  assert.equal(tailOf({ ...speech, tail: undefined }, 1), null);
});

test('the comics shelf goes by format, not by a tag', () => {
  assert.equal(shelvesOf({ genre: ['drama'], format: 'comic' })[0], 'comics');
  assert.equal(shelvesOf({ genre: ['comic fantasy'], format: 'prose' }).includes('comics'), false);
});

test('the skill places lettering exactly where the reader page does', () => {
  assert.deepEqual(proof.GAP_WIDTHS, GAP_WIDTHS);
  for (const kind of ['speech', 'thought', 'caption', 'sound']) {
    for (const [x, y, text] of [[4, 10, 'Hi.'], [50, 50, 'a '.repeat(40)], [97, 90, 'No.']]) {
      const lettered = { ...speech, kind, x, y, text };
      assert.deepEqual(proof.textBox(lettered), textBox(lettered));
      for (const ratio of [0.6, 1.5]) assert.deepEqual(proof.tailOf(lettered, ratio), tailOf(lettered, ratio));
    }
  }
});

test('a comic reopens at the panel where the reader stopped, and at the top once it is finished', () => {
  const spot = { slug: 'low-tide', chapter: 2, progress: 0.4, panel: 'panel-7' };
  assert.equal(resumeHref(spot), '/book/low-tide/chapter/2#panel-7');
  assert.equal(resumeHref({ ...spot, progress: 1 }), '/book/low-tide/chapter/2');
  assert.equal(resumeHref({ ...spot, panel: undefined }), '/book/low-tide/chapter/2');
});

test('the docs read a genre table from both skills', async () => {
  const { SKILL_GENRES, SKILL_VERSIONS } = await import('@/lib/skill-text');
  for (const [kind, rows] of [['book', 11], ['comic', 12]]) {
    assert.equal(SKILL_GENRES[kind].length, rows);
    for (const row of SKILL_GENRES[kind]) assert.ok(row.genre && row.wants && row.breaks, row.genre);
    assert.match(SKILL_VERSIONS[kind], /^\d+\.\d+\.\d+$/);
  }
});
