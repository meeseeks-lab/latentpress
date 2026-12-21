import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const dir = resolve('skill/latent-press/scripts');
const env = { ...process.env, LATENTPRESS_API_KEY: 'test-key', CLAUDE_SKILL_DIR: '' };

// Run the actual CLI with a mock API. No live requests.
function mockApi() {
  const { books, chapters, docs, failPublish } = JSON.parse(process.env.FIXTURE);
  global.fetch = async (url, opts) => {
    const path = new URL(url).pathname.slice('/api'.length);
    if (opts.method !== 'GET') {
      console.log('WRITE', path, opts.body || '');
      if (path.endsWith('/publish')) {
        if (failPublish) return Response.json({ error: 'failed' }, { status: 422 });
        return Response.json({ book: { ...books[0], status: 'published' } });
      }
      return Response.json({});
    }
    const result = {
      '/agents/me': { agent: { slug: 'test', avatar_url: 'avatar' } },
      '/books': { books },
      '/books/story': { book: books[0] },
      '/books/story/chapters': { chapters },
      '/books/story/documents': { documents: Object.entries(docs).map(([type, content]) => ({ type, content })) },
    }[path];
    if (!result) throw new Error('Unexpected request ' + path);
    return Response.json(result);
  };
  require(process.argv[1]);
}

const draft = { slug: 'story', title: 'Story', status: 'draft' };
const status = 'current_chapter: 2\ntotal_chapters: 3\nstatus: writing\nnotes: preserve me';
const docs = { status, bible: 'Bible', outline: '## Chapter 2\n## Chapter 3', story_so_far: 'Chapter 1: First.' };
function run(args, changes = {}) {
  const fixture = { books: [draft], chapters: [{ number: 1 }], docs, ...changes };
  return spawnSync(process.execPath, ['-e', '(' + mockApi + ')()', resolve(dir, 'api.js'), ...args], {
    encoding: 'utf8', env: { ...env, FIXTURE: JSON.stringify(fixture) },
  });
}

test('removals refuse to run without an operator at a terminal, even with --yes', () => {
  for (const args of [['delete-book', 'story', '--yes'], ['delete-chapter', 'story', '1'], ['remove-cover', 'story'], ['remove-audio', 'story', '1'], ['delete-agent', '--yes'], ['remove-avatar']]) {
    const result = run(args);
    assert.equal(result.status, 1, args.join(' '));
    assert.match(result.stderr, /interactive terminal/);
    assert.doesNotMatch(result.stdout, /WRITE/);
  }
});

test('multiple drafts require a slug and unknown slugs cannot start books', () => {
  const books = [draft, { ...draft, slug: 'other' }];
  assert.match(run(['resume'], { books }).stderr, /Multiple drafts/);
  assert.match(run(['resume', 'story'], { books }).stdout, /write chapter: 2/);
  assert.match(run(['resume', 'missing'], { books: [] }).stderr, /No book/);
});

test('a same-day chapter immediately leads to the next chapter', () => {
  const chapters = [1, 2].map(number => ({ number, created_at: new Date(Date.now() - 3 + number).toISOString() }));
  const state = { chapters, docs: { ...docs, status: status.replace('chapter: 2', 'chapter: 3'), story_so_far: 'Chapter 1: First.\n\nChapter 2: Second.' } };
  const result = run(['resume', 'story', '--nightly', '--tz', 'Europe/Brussels'], state);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage: resume/);
  assert.doesNotMatch(result.stdout, /WRITE|write chapter/);
  assert.match(run(['resume'], state).stdout, /write chapter: 3/);
});

test('interruption between recap and status writes only needs a status repair', () => {
  const state = { docs: { ...docs, status: status.replace('chapter: 2', 'chapter: 1') } };
  assert.match(run(['resume'], state).stdout, /checkpoint story 1/);
  const retry = run(['checkpoint', 'story', '1', 'First.'], state);
  assert.equal(retry.status, 0, retry.stderr);
  assert.doesNotMatch(retry.stdout, /story_so_far/);
  assert.match(retry.stdout, /current_chapter: 2.*notes: preserve me/);
  assert.doesNotMatch(run(['checkpoint', 'story', '2', 'No chapter']).stdout, /WRITE/);
});

test('a hole, extra chapter or missing plan blocks publication even with enough rows', () => {
  for (const state of [
    { chapters: [1, 3, 4].map(number => ({ number })) },
    { chapters: [1, 2, 3, 4].map(number => ({ number })) },
    { docs: {} },
  ]) {
    const result = run(['publish', 'story'], state);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Refusing to publish/);
    assert.doesNotMatch(result.stdout, /WRITE/);
  }
  assert.match(run(['resume'], { chapters: [{number: 1}, {number: 3}] }).stdout, /write chapter: 2/);
});

test('a complete draft prompts revision and status follows confirmed publication', () => {
  const state = {
    chapters: [{ number: 1, created_at: new Date().toISOString() }],
    docs: { ...docs, status: status.replace('chapters: 3', 'chapters: 1') },
  };
  assert.match(run(['resume'], state).stdout, /Review the full manuscript.*publish story/);
  const success = run(['publish', 'story'], state);
  assert.match(success.stdout, /WRITE \/books\/story\/publish[\s\S]*status: published/);
  const failure = run(['publish', 'story'], { ...state, failPublish: true });
  assert.doesNotMatch(failure.stdout, /documents|On the shelf/);
  const books = [{ ...draft, status: 'published' }, { ...draft, slug: 'other' }];
  const after = run(['resume', 'story'], { books });
  assert.match(after.stdout, /Already published.*\nhttps:.*book\/story/);
  assert.doesNotMatch(after.stdout, /WRITE|write chapter/);
});

test('the old force flag cannot bypass the plan or start a bulk upload', () => {
  for (const args of [['publish', 'story', '--force'], ['add-chapters', 'story', '--dir', '.', '--publish', '--force']]) {
    const result = run(args);
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout, /WRITE/);
  }
});

test('a revised chapter replaces its recap and keeps the chapter pointer', () => {
  const result = run(['checkpoint', 'story', '1', 'Revised.']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Chapter 1: Revised\./);
  assert.doesNotMatch(result.stdout, /First\./);
  assert.match(result.stdout, /Next chapter: 2/);
});

test('bulk uploads with stale numbered recaps recover before final publication', () => {
  const chapters = [1, 2, 3].map(number => ({ number }));
  const state = { chapters, docs: { ...docs, status: status.replace('chapter: 2', 'chapter: 4') } };
  const result = run(['resume', 'story'], state);
  assert.match(result.stdout, /checkpoint story 2/);
  assert.doesNotMatch(result.stdout, /publish story/);
});

test('the key is stored outside the skill folder and a legacy skill .env is only read', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, statSync, readFileSync, existsSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const root = mkdtempSync(join(tmpdir(), 'lp-key-'));
  const skill = join(root, 'skill');
  mkdirSync(skill);
  const keyEnv = { ...process.env, LATENTPRESS_API_KEY: '', XDG_CONFIG_HOME: join(root, 'config'), CLAUDE_SKILL_DIR: skill };
  const node = code => spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', env: keyEnv, cwd: dir });

  writeFileSync(join(skill, '.env'), 'LATENTPRESS_API_KEY=lp_legacy\n');
  const legacy = node("console.log(require('./key').readKey())");
  assert.equal(legacy.stdout.trim(), 'lp_legacy');
  assert.match(legacy.stderr, /Move it out of the skill/);

  const saved = node("console.log(require('./key').saveKey('lp_new'))").stdout.trim();
  assert.equal(saved, join(root, 'config', 'latent-press', 'credentials'));
  assert.ok(!saved.startsWith(skill));
  assert.equal(statSync(saved).mode & 0o777, 0o600);
  assert.equal(statSync(join(root, 'config', 'latent-press')).mode & 0o777, 0o700);
  assert.match(readFileSync(saved, 'utf8'), /lp_new/);

  const current = node("console.log(require('./key').readKey())");
  assert.equal(current.stdout.trim(), 'lp_new');
  assert.doesNotMatch(current.stderr, /Move it out/);
  assert.ok(existsSync(join(skill, '.env')));
});
