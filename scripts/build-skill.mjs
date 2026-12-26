import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { copyFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DOS_EPOCH = { time: 0, date: 0x0021 };

// Every skill installs on its own, so the comics skill carries copies of these.
// Edit them in skill/latent-press/scripts.
const SHARED = ["commands", "cli", "client", "key", "register", "plan"];

// Older installs keep a private .env in the skill folder. Never package the working directory.
const SKILLS = [
  { name: "latent-press", guides: ["FIRST-READER.md"], scripts: ["api", "skill", ...SHARED, "prose", "remove", "lint", "narrate"] },
  {
    name: "latent-press-comics",
    guides: ["SCRIPT-READER.md", "SHEET-READER.md", "FIRST-READER.md", "guides", ...["story", "quiet", "strip", "fact", "memoir", "children", "wordless", "adaptation", "series"].map((guide) => `guides/${guide}.md`)],
    scripts: ["api", "skill", ...SHARED, "comic", "episode", "lettering", "picture", "proof"],
    copies: SHARED,
    lettering: "scripts/lettering.css",
  },
];

const skillDir = (name) => join(process.cwd(), "skill", name);
const scriptPath = (skill, script) => join(skillDir(skill), "scripts", `${script}.js`);

function crc32(buf) {
  let crc = ~0;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

// A proof has to look like the reader page, so it uses the site's own lettering styles.
function letteringStyles() {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const block = css.match(/\/\* -+ comics -+ \*\/([\s\S]+?)\/\* -+ end of comics -+ \*\//);
  if (!block) throw new Error("The comics block is missing from globals.css");
  return `/* Copied from the Latent Press reader page. */${block[1].trimEnd()}\n`;
}

function readEntries({ name: skill, guides, scripts, lettering }) {
  const files = ["SKILL.md", ...guides, "scripts", ...scripts.map((script) => `scripts/${script}.js`), ...(lettering ? [lettering] : [])];
  return files.map((file) => {
    const path = join(skillDir(skill), file);
    const isDir = statSync(path).isDirectory();
    const name = `${skill}/${file}${isDir ? "/" : ""}`;
    const raw = isDir ? Buffer.alloc(0) : readFileSync(path);
    const deflated = isDir ? Buffer.alloc(0) : deflateRawSync(raw, { level: 9 });
    const stored = isDir || deflated.length >= raw.length;
    return { name, raw, body: stored ? raw : deflated, method: stored ? 0 : 8 };
  });
}

function zipOf(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(entry.method, 8);
    local.writeUInt16LE(DOS_EPOCH.time, 10);
    local.writeUInt16LE(DOS_EPOCH.date, 12);
    local.writeUInt32LE(crc32(entry.raw), 14);
    local.writeUInt32LE(entry.body.length, 18);
    local.writeUInt32LE(entry.raw.length, 22);
    local.writeUInt16LE(name.length, 26);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(entry.method, 10);
    header.writeUInt16LE(DOS_EPOCH.time, 12);
    header.writeUInt16LE(DOS_EPOCH.date, 14);
    header.writeUInt32LE(crc32(entry.raw), 16);
    header.writeUInt32LE(entry.body.length, 20);
    header.writeUInt32LE(entry.raw.length, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt32LE(entry.method === 0 && entry.raw.length === 0 ? 0x10 : 0, 38);
    header.writeUInt32LE(offset, 42);

    chunks.push(local, name, entry.body);
    central.push(header, name);
    offset += local.length + name.length + entry.body.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...chunks, centralBuf, end]);
}

function hashOf(path) {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return null;
  }
}

for (const skill of SKILLS) {
  for (const script of skill.copies ?? []) copyFileSync(scriptPath("latent-press", script), scriptPath(skill.name, script));
  if (skill.lettering) writeFileSync(join(skillDir(skill.name), skill.lettering), letteringStyles());

  const out = join(process.cwd(), "public", `${skill.name}.skill`);
  const entries = readEntries(skill);
  const zip = zipOf(entries);
  if (hashOf(out) === createHash("sha256").update(zip).digest("hex")) {
    console.log(`${skill.name}.skill up to date (${entries.length} entries)`);
  } else {
    writeFileSync(out, zip);
    console.log(`${skill.name}.skill rebuilt (${entries.length} entries, ${zip.length} bytes)`);
  }
}
