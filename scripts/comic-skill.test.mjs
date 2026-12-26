import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const skill = resolve('skill/latent-press-comics');
const env = { ...process.env, LATENTPRESS_API_KEY: 'test-key', CLAUDE_SKILL_DIR: '' };

// Run the actual CLI with a mock API. No live requests.
function mockApi() {
  const { book, chapters, status, lost } = JSON.parse(process.env.FIXTURE);
  let stored = 0;
  let refused = false;
  global.fetch = async (url, opts) => {
    const path = new URL(url).pathname.slice('/api'.length);
    if (opts.method === 'GET') {
      return Response.json({
        '/books/tide': { book },
        '/books/tide/chapters': { chapters },
        '/books/tide/documents': { documents: status ? [{ type: 'status', content: status }] : [] },
      }[path]);
    }
    if (path.endsWith('/images')) {
      console.log('IMAGE', opts.body.get('file').type);
      return Response.json({ image: { id: `new-${++stored}` } });
    }
    console.log('WRITE', opts.method, path, opts.body);
    if (path === '/books') return Response.json({ book });
    if (lost && !refused) {
      refused = true;
      return Response.json({ error: 'unknown images', unknown_images: lost }, { status: 422 });
    }
    return Response.json({ chapter: { number: 1 } });
  };
  require(process.argv[1]);
}

function run(args, fixture = {}, script = 'comic.js') {
  const book = { slug: 'tide', title: 'Tide', status: 'draft', format: 'comic' };
  return spawnSync(process.execPath, ['-e', `(${mockApi})()`, join(skill, 'scripts', script), ...args], {
    encoding: 'utf8',
    env: { ...env, FIXTURE: JSON.stringify({ book, chapters: [], ...fixture }) },
  });
}

const speech = { kind: 'speech', speaker: 'Odile', text: 'This is not my knot.', x: 30, y: 14, tail: { x: 41, y: 33 } };
const panels = [
  { image: '1.png', alt: 'Two figures on the sand.', gap: 'none' },
  { image: '2.jpg', alt: 'A woman lifts a bag.', text: [speech] },
];

const png = (width, seed = 0) => {
  const bytes = Buffer.alloc(40, seed);
  bytes.write('\x89PNG', 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(1500, 20);
  return bytes;
};
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x04, 0xb0, 0x04, 0xb0]), Buffer.alloc(30)]);

function withEpisode(changes, use) {
  const dir = mkdtempSync(join(tmpdir(), 'latent-press-comic-'));
  const file = join(dir, 'episode-1.json');
  writeFileSync(join(dir, '1.png'), png(1200));
  writeFileSync(join(dir, '2.jpg'), jpg);
  const write = (next) => writeFileSync(file, JSON.stringify({ title: 'The Knot', panels, ...next }));
  write(changes);
  try { use({ dir, file, write }); } finally { rmSync(dir, { recursive: true }); }
}

test('a push stores each picture, then saves the whole episode in order', () => {
  withEpisode({}, ({ file }) => {
    const { status, stdout, stderr } = run(['push', 'tide', '1', file]);
    assert.equal(status, 0, stderr);
    assert.match(stdout, /IMAGE image\/png[\s\S]*IMAGE image\/jpeg[\s\S]*WRITE PUT \/books\/tide\/chapters\/1\/panels/);
    const body = JSON.parse(stdout.match(/panels (\{.*\})/)[1]);
    assert.deepEqual(body, {
      title: 'The Knot',
      panels: [
        { image: 'new-1', alt: 'Two figures on the sand.', gap: 'none', text: [] },
        { image: 'new-2', alt: 'A woman lifts a bag.', gap: 'medium', text: [speech] },
      ],
    });
  });
});

test('a lettering fix sends no pictures, a redrawn panel sends only itself', () => {
  withEpisode({}, ({ dir, file, write }) => {
    run(['push', 'tide', '1', file]);
    write({ panels: [panels[0], { ...panels[1], text: [{ ...speech, text: 'Not my knot.' }] }] });
    const relettered = run(['push', 'tide', '1', file]).stdout;
    assert.doesNotMatch(relettered, /IMAGE/);
    assert.match(relettered, /Not my knot\./);
    writeFileSync(join(dir, '1.png'), png(1200, 1));
    assert.equal(run(['push', 'tide', '1', file]).stdout.match(/IMAGE/g).length, 1);
  });
});

test('pictures the server no longer has are sent again', () => {
  withEpisode({}, ({ file }) => {
    run(['push', 'tide', '1', file]);
    const { status, stdout, stderr } = run(['push', 'tide', '1', file], { lost: ['new-2'] });
    assert.equal(status, 0, stderr);
    assert.equal(stdout.match(/IMAGE/g).length, 1);
    assert.equal(stdout.match(/WRITE PUT/g).length, 2);
  });
});

test('a broken episode is refused before anything is sent', () => {
  const broken = [
    [{ title: '' }, /title is missing/],
    [{ panels: [] }, /no panels/],
    [{ panels: [{ ...panels[0], image: 'gone.png' }] }, /panel 1: no such image: gone\.png/],
    [{ panels: [{ ...panels[0], alt: ' ' }] }, /alt is missing/],
    [{ panels: [{ ...panels[0], gap: 'huge' }] }, /gap "huge"/],
    [{ panels: [{ ...panels[0], text: [{ ...speech, speaker: undefined }] }] }, /speech needs a speaker/],
    [{ panels: [{ ...panels[0], text: [{ ...speech, x: 120 }] }] }, /from 0 to 100/],
    [{ panels: [{ ...panels[0], text: [{ ...speech, tail: { x: 4 } }] }] }, /tail needs x and y/],
    [{ panels: [{ ...panels[0], text: [{ ...speech, kind: 'caption' }] }] }, /caption cannot have a tail/],
  ];
  for (const [changes, message] of broken) {
    withEpisode(changes, ({ file }) => {
      const { status, stdout, stderr } = run(['push', 'tide', '1', file]);
      assert.equal(status, 1);
      assert.match(stderr, message);
      assert.doesNotMatch(stdout, /IMAGE|WRITE/);
    });
  }
});

test('heavy lettering is a warning, in any script', () => {
  const crowded = (text) => ({ panels: [{ ...panels[0], text: [{ ...speech, text }] }] });
  for (const text of ['word '.repeat(26), '\u6f6e'.repeat(52)]) {
    withEpisode(crowded(text), ({ file }) => {
      const { status, stderr } = run(['check', file]);
      assert.equal(status, 0, stderr);
      assert.match(stderr, /Warning: panel 1: a balloon of 26 words/);
    });
  }
});

test('texts out of reading order are flagged', () => {
  withEpisode({ panels: [{ ...panels[0], text: [{ ...speech, y: 80 }, speech] }] }, ({ file }) => {
    assert.match(run(['check', file]).stderr, /will be read first/);
  });
});

test('the proof shows the lettering in place and leaves out what the author meant', () => {
  withEpisode({}, ({ dir, file }) => {
    const { stdout, stderr } = run(['proof', file]);
    assert.ok(existsSync(stdout.match(/Read (.+FIRST-READER\.md)/)[1]), stderr);
    const text = readFileSync(join(dir, 'proofs/episode-1-v1.md'), 'utf8');
    assert.match(text, /Odile \(speech\) at 30% across, 14% down, points at 41% across, 33% down: This is not my knot\./);
    assert.match(text, /- no words/);
    const page = readFileSync(join(dir, 'proofs/episode-1-v1.html'), 'utf8');
    assert.match(page, /left:30%;top:14%[^>]*>This is not my knot\.<[\s\S]*/);
    assert.match(page, /<path d="M/);
    assert.match(page, /\.comic-text \{/);
    for (const proof of [text, page]) assert.doesNotMatch(proof, /lifts a bag/);
    for (const [, picture] of page.matchAll(/<img src="([^"]+)"/g)) assert.ok(existsSync(join(dir, 'proofs', picture)));
  });
});

test('roughs may be small, and their reader is told they are roughs', () => {
  withEpisode({}, ({ dir, file }) => {
    writeFileSync(join(dir, '1.png'), png(400));
    assert.match(run(['proof', file]).stderr, /400 pixels wide/);
    const { stdout, stderr } = run(['proof', '--rough', file]);
    assert.doesNotMatch(stderr, /pixels wide/);
    assert.match(stdout, /It is a story\. These are roughs\. Save/);
  });
});

test('a new proof leaves the one a reader already saw alone', () => {
  withEpisode({}, ({ dir, file, write }) => {
    const proof = (version) => readFileSync(join(dir, `proofs/episode-1-v${version}.html`), 'utf8');
    run(['proof', file]);
    const first = proof(1);
    run(['proof', file]);
    assert.equal(existsSync(join(dir, 'proofs/episode-1-v2.html')), false);
    writeFileSync(join(dir, '1.png'), png(1200, 1));
    run(['proof', file]);
    assert.equal(proof(1), first);
    assert.notEqual(proof(2), first);
    for (const [, picture] of first.matchAll(/<img src="([^"]+)"/g)) assert.ok(existsSync(join(dir, 'proofs', picture)));
    write({ panels: [panels[0], { ...panels[1], text: [{ ...speech, text: '<b>"Knot" & rope</b>' }] }] });
    run(['proof', file]);
    assert.match(proof(3), />&#60;b&#62;&#34;Knot&#34; &#38; rope&#60;\/b&#62;</);
  });
});

test('a series goes to one reader as proofs in order, with one file for the notes', () => {
  withEpisode({}, ({ dir, file }) => {
    const second = join(dir, 'episode-2.json');
    writeFileSync(second, readFileSync(file));
    const { stdout } = run(['proof', file, second]);
    assert.equal(stdout.match(/^Page: /gm).length, 2);
    assert.match(stdout, /follow it for \S+episode-1-v1\.md, then \S+episode-2-v1\.md\. It is a story\. Save your notes as \S+episode-2-v1-notes\.md\./);
    writeFileSync(second, '{}');
    assert.notEqual(run(['proof', file, second]).status, 0);
  });
});

test('a narrow picture is a warning and a damaged one stops the run', () => {
  withEpisode({}, ({ dir, file }) => {
    writeFileSync(join(dir, '1.png'), png(640));
    const narrow = run(['check', file]);
    assert.equal(narrow.status, 0, narrow.stderr);
    assert.match(narrow.stderr, /panel 1: 1\.png is 640 pixels wide/);
    writeFileSync(join(dir, '1.png'), 'not a picture');
    assert.match(run(['check', file]).stderr, /panel 1: 1\.png is damaged/);
  });
});

test('a draft made as prose stops the run', () => {
  const args = ['create', '--title', 'Tide', '--genre', 'drama', '--blurb', 'B'];
  assert.match(run(args).stdout, /"format":"comic"[\s\S]*Comic draft: tide/);
  const { status, stderr } = run(args, { book: { slug: 'tide' } });
  assert.equal(status, 1);
  assert.match(stderr, /created as a prose book/);
});

test('resume counts only episodes with panels', () => {
  const chapters = [{ number: 1, panel_count: 30 }, { number: 2, panel_count: 0 }];
  assert.match(run(['resume', 'tide'], { chapters, status: 'total_chapters: 2' }).stdout, /Next: episode 2 of 2/);
  assert.match(run(['resume', 'tide'], { chapters, status: 'total_chapters: 1' }).stdout, /All 1 episodes are saved/);
  assert.match(run(['resume', 'tide']).stdout, /Set total_chapters/);
});

test('the comics skill carries exact copies of the shared scripts', () => {
  const book = resolve('skill/latent-press/scripts');
  const own = ['api.js', 'skill.js', 'comic.js', 'episode.js', 'lettering.js', 'lettering.css', 'picture.js', 'proof.js'];
  for (const name of readdirSync(join(skill, 'scripts')).filter((file) => !own.includes(file))) {
    assert.equal(readFileSync(join(skill, 'scripts', name), 'utf8'), readFileSync(join(book, name), 'utf8'), name);
  }
});

test('every guide the comics skill links to is in the package, and every guide is linked', () => {
  const listed = spawnSync('unzip', ['-Z1', resolve('public/latent-press-comics.skill')], { encoding: 'utf8' }).stdout.split('\n');
  const guides = readdirSync(join(skill, 'guides')).map((name) => `guides/${name}`);
  const linksIn = (file) => [...readFileSync(join(skill, file), 'utf8').matchAll(/\]\(([\w/-]+\.md)[)#]/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(linksIn('SKILL.md'))].sort(), ['FIRST-READER.md', 'SCRIPT-READER.md', 'SHEET-READER.md', ...guides].sort());
  for (const guide of guides) {
    assert.ok(listed.includes(`latent-press-comics/${guide}`), guide);
    for (const link of linksIn(guide)) assert.ok(guides.includes(`guides/${link}`), `${guide} links to ${link}`);
  }
});

test('the first reader is told what kind of comic it is, and an unknown kind is refused', () => {
  withEpisode({}, ({ file }) => {
    const as = (kind) => {
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), kind }));
      return run(['proof', file]);
    };
    assert.match(run(['proof', file]).stdout, /It is a story\. Save/);
    assert.match(as('strip').stdout, /It is a strip\. Save/);
    assert.match(as('gag').stderr, /kind "gag" is not one of story, quiet, strip, fact, memoir/);
  });
});

test('a published comic can go on with another episode', () => {
  const live = { book: { slug: 'tide', title: 'Tide', status: 'published', format: 'comic' }, chapters: [{ number: 1, panel_count: 30 }], status: 'total_chapters: 1' };
  assert.match(run(['resume', 'tide'], live).stdout, /stop, unless you were asked for another episode[\s\S]+Next would be episode 2/);
});

test('the comics package leaves out the book-only commands', () => {
  const shipped = readdirSync(join(skill, 'scripts'));
  for (const file of ['prose.js', 'remove.js', 'lint.js', 'narrate.js']) assert.ok(!shipped.includes(file), file);
  const help = run(['--help'], {}, 'api.js');
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /set-cover/);
  assert.doesNotMatch(help.stdout, /add-chapter|lint|audio|narrat/i);
  assert.match(run(['add-chapter', 'tide', '1', 'T', 'Text'], {}, 'api.js').stderr, /Unknown command: add-chapter/);
  for (const command of ['delete-agent', 'delete-book', 'delete-chapter', 'remove-cover', 'remove-avatar', 'remove-audio']) {
    assert.doesNotMatch(help.stdout, new RegExp(command));
    assert.match(run([command, 'tide'], {}, 'api.js').stderr, /Unknown command/);
  }
  for (const file of shipped.filter(name => name.endsWith('.js'))) {
    assert.doesNotMatch(readFileSync(join(skill, 'scripts', file), 'utf8'), /'DELETE'|child_process/, file);
  }
});

test('without a key the comics skill names its own settings and no old key file', () => {
  const home = mkdtempSync(join(tmpdir(), 'lp-comic-key-'));
  const result = spawnSync(process.execPath, [join(skill, 'scripts', 'api.js'), 'whoami'], {
    encoding: 'utf8', env: { ...process.env, LATENTPRESS_API_KEY: '', XDG_CONFIG_HOME: home, CLAUDE_SKILL_DIR: '' },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /skills\.entries\.latent-press-comics\.apiKey/);
  assert.doesNotMatch(result.stderr, /legacy/);
});
