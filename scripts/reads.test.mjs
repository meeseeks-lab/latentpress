import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const root = new URL('..', import.meta.url);
const reactStub = 'data:text/javascript,export const useEffect = run => { globalThis.cleanup = run(); }';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react') return next(reactStub, context);
    if (specifier.startsWith('@/')) return next(new URL('src/' + specifier.slice(2) + '.ts', root).href, context);
    return next(specifier, context);
  },
});

const page = {};
const stored = () => {
  const items = new Map();
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
};
const target = () => {
  const listeners = new Map();
  return {
    addEventListener: (name, run) => listeners.set(name, run),
    removeEventListener: name => listeners.delete(name),
    fire: (name, event) => listeners.get(name)?.(event),
  };
};
const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

mock.timers.enable({ apis: ['setInterval', 'Date'] });

beforeEach(() => {
  Object.assign(page, { visible: true, endTop: 5_000, playing: false, pings: [] });
  define('window', {
    ...target(),
    innerHeight: 800,
    localStorage: stored(),
    sessionStorage: stored(),
    setInterval: (...args) => setInterval(...args),
    clearInterval: id => clearInterval(id),
  });
  define('document', {
    ...target(),
    get visibilityState() { return page.visible ? 'visible' : 'hidden'; },
    querySelector: selector =>
      selector === 'audio' ? { paused: !page.playing } : { getBoundingClientRect: () => ({ top: page.endTop }) },
  });
  define('navigator', { webdriver: false });
  define('performance', { now: () => Date.now() });
  define('fetch', async (url, { body }) => {
    const { number, finished } = JSON.parse(body);
    page.pings.push(`${number}:${finished ? 'finished' : 'read'}`);
  });
});

const { earnedMarks, finishedAfterMs, readAfterMs } = await import('@/lib/read-tracking');
const { useReadTracking } = await import('@/lib/hooks/use-read-tracking');

const open = (chapter = {}) => useReadTracking({ slug: 'b', number: 1, words: 3_000, isLast: false, ...chapter });
const wait = seconds => { for (let i = 0; i < seconds; i++) mock.timers.tick(1_000); };
const touch = (isTrusted = true) => window.fire('wheel', { isTrusted });

test('the wait grows with the chapter, within limits', () => {
  assert.equal(readAfterMs(0), 5_000);
  assert.equal(readAfterMs(250), 15_000);
  assert.equal(readAfterMs(4_000), 30_000);
  assert.equal(finishedAfterMs(4_000), 240_000);
  assert.deepEqual(earnedMarks({ activeMs: 240_000, hadInput: true, reachedEnd: true }, 4_000), ['read', 'finished']);
});

test('a crawler that loads the page and waits is never counted', () => {
  open({ isLast: true });
  page.endTop = 0;
  wait(600);
  touch(false);
  wait(600);
  assert.deepEqual(page.pings, []);
});

test('a driven browser is never counted', () => {
  navigator.webdriver = true;
  open();
  touch();
  wait(600);
  assert.deepEqual(page.pings, []);
});

test('leaving early is not a read, staying is, and it counts once', () => {
  open();
  touch();
  wait(29);
  assert.deepEqual(page.pings, []);
  wait(1);
  assert.deepEqual(page.pings, ['1:read']);
  cleanup();
  open();
  touch();
  wait(60);
  assert.deepEqual(page.pings, ['1:read']);
});

test('time in a hidden tab does not count unless the narration is playing', () => {
  open();
  touch();
  page.visible = false;
  wait(300);
  assert.deepEqual(page.pings, []);
  page.playing = true;
  wait(30);
  assert.deepEqual(page.pings, ['1:read']);
});

test('a book is finished at the end of its last chapter, not on opening it', () => {
  open({ number: 9, isLast: true });
  touch();
  wait(200);
  assert.deepEqual(page.pings, ['9:read']);
  page.endTop = 700;
  wait(1);
  assert.deepEqual(page.pings, ['9:read', '9:finished']);
});

test('jumping to the end is a read but not a finish until enough time has passed', () => {
  open({ isLast: true });
  touch();
  page.endTop = 0;
  wait(179);
  assert.deepEqual(page.pings, ['1:read']);
  wait(1);
  assert.deepEqual(page.pings, ['1:read', '1:finished']);
});

test('narration played to the end finishes the last chapter', () => {
  open({ words: 100, isLast: true });
  touch();
  page.visible = false;
  page.playing = true;
  wait(10);
  document.fire('ended', {});
  wait(1);
  assert.deepEqual(page.pings, ['1:read', '1:finished']);
});
