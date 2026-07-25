#!/usr/bin/env node
// Packs skills/<name>/ into dist/<name>.zip, folder-rooted, for upload surfaces that take a
// zip rather than a git repo (claude.ai Settings → Capabilities, the /v1/skills API).
//
// Folder-rooted means the archive's first path segment is the skill name — SKILL.md at the
// root of the zip is rejected. Output is byte-reproducible: fixed 1980 timestamps, sorted
// entries, no dependencies, stock Node.
//
//   node scripts/bundle.mjs               # every skill under skills/
//   node scripts/bundle.mjs skill-review [more…]
//   node scripts/bundle.mjs --out build   # somewhere other than dist/

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS = path.join(REPO, 'skills');

// Reserved words that make claude.ai and /v1/skills reject an upload on the name alone.
const RESERVED = ['anthropic', 'claude'];
const MAX_BYTES = 30 * 1024 * 1024;

const CRC = (() => {
  const t = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c;
  }
  return t;
})();

const crc32 = (buf) => {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};

const walk = (dir, base = dir, acc = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.name === 'node_modules' || e.name.startsWith('.git') || e.name === '.DS_Store') continue;
    const p = path.join(dir, e.name);
    const st = fs.statSync(p); // resolves symlinks — the archive gets content, not links
    if (st.isDirectory()) walk(p, base, acc);
    else if (st.isFile()) acc.push({ abs: p, rel: path.relative(base, p).split(path.sep).join('/') });
  }
  return acc;
};

/** Minimal store/deflate zip writer. Entries are {name, data}; names use forward slashes. */
function zip(entries) {
  const local = [];
  const central = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const store = deflated.length >= data.length;
    const body = store ? data : deflated;
    const method = store ? 0 : 8;
    const sum = crc32(data);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4); // version needed
    lh.writeUInt16LE(0, 6); // flags
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(0, 10); // time — fixed for reproducibility
    lh.writeUInt16LE(0x0021, 12); // date — 1980-01-01
    lh.writeUInt32LE(sum, 14);
    lh.writeUInt32LE(body.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28); // extra
    local.push(lh, nameBuf, body);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(0x031e, 4); // made by: unix, spec 3.0
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x0021, 14);
    cd.writeUInt32LE(sum, 16);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30); // extra
    cd.writeUInt16LE(0, 32); // comment
    cd.writeUInt16LE(0, 34); // disk
    cd.writeUInt16LE(0, 36); // internal attrs
    cd.writeUInt32LE((0o100644 << 16) >>> 0, 38); // external attrs: regular file, 644
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);

    offset += lh.length + nameBuf.length + body.length;
  }

  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...local, cdBuf, eocd]);
}

const argv = process.argv.slice(2);
const outIdx = argv.indexOf('--out');
if (outIdx !== -1 && !argv[outIdx + 1]) {
  console.error('--out needs a directory');
  process.exit(1);
}
// The index of --out's value, or -1 when the flag is absent. Guarding this matters: an
// unguarded `outIdx + 1` is 0 without the flag, which silently discards the first skill name.
const outValIdx = outIdx === -1 ? -1 : outIdx + 1;
const outDir = path.resolve(REPO, outIdx === -1 ? 'dist' : argv[outValIdx]);
const names = argv.filter((a, i) => !a.startsWith('--') && i !== outValIdx);

const targets = names.length
  ? names.map((n) => path.basename(n))
  : fs
      .readdirSync(SKILLS, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();

if (!targets.length) {
  console.error('no skills found under skills/');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
let failed = false;

for (const name of targets) {
  const dir = path.join(SKILLS, name);
  if (!fs.existsSync(path.join(dir, 'SKILL.md'))) {
    console.error(`✗ ${name}: no SKILL.md in skills/${name}`);
    failed = true;
    continue;
  }

  const files = walk(dir);
  const buf = zip(files.map((f) => ({ name: `${name}/${f.rel}`, data: fs.readFileSync(f.abs) })));
  const out = path.join(outDir, `${name}.zip`);
  fs.writeFileSync(out, buf);

  const notes = [];
  const reserved = RESERVED.filter((w) => name.includes(w));
  if (reserved.length) notes.push(`name contains ${reserved.join(', ')} — rejected by claude.ai and /v1/skills`);
  if (buf.length > MAX_BYTES) notes.push('over the 30 MB upload limit');

  const kb = (buf.length / 1024).toFixed(1);
  console.log(`✓ ${path.relative(REPO, out)}  ${files.length} files  ${kb} KB`);
  for (const n of notes) console.log(`  ⚠ ${n}`);
}

process.exit(failed ? 1 : 0);
