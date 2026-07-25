#!/usr/bin/env node
// Gate for a published skills repo: the manifest agrees with the tree, and nothing in the tree
// assumes this checkout. Stock Node, no dependencies, no network — CI runs exactly what you can
// run locally.
//
// This covers what `claude plugin validate .` does not: the conflicting-manifest trap, skills
// present on disk but missing from the manifest, name/directory mismatch, and non-portable
// paths. Run both.
//
//   node scripts/validate.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Reserved words: a skill whose name contains either is rejected by claude.ai and /v1/skills on
// the name alone, while installing fine everywhere else — so nothing catches it until someone
// tries the upload path. A published repo has no reason to ship a name that is blocked on arrival.
const RESERVED = ['anthropic', 'claude'];

const errors = [];
const warnings = [];
const fail = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const rel = (p) => path.relative(REPO, p).split(path.sep).join('/');

// ── manifest ────────────────────────────────────────────────────────────────
const manifestPath = path.join(REPO, '.claude-plugin', 'marketplace.json');
let manifest = null;
if (!fs.existsSync(manifestPath)) fail('.claude-plugin/marketplace.json is missing');
else {
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (e) {
    fail(`.claude-plugin/marketplace.json does not parse: ${e.message}`);
  }
}

const declared = new Set();

if (manifest) {
  if (!manifest.name) fail('marketplace.json: no "name"');
  if (!manifest.owner?.name) fail('marketplace.json: no "owner.name"');
  if (!Array.isArray(manifest.plugins) || !manifest.plugins.length) fail('marketplace.json: "plugins" is empty');
  if (!manifest.metadata?.description) warn('marketplace.json: no "metadata.description" — some clients show the repo unlabelled');

  for (const p of manifest.plugins ?? []) {
    const id = p.name ?? '(unnamed)';
    if (!p.name) fail('marketplace.json: a plugin entry has no "name"');
    if (!p.source) fail(`marketplace.json: plugin "${id}" has no "source"`);
    if (typeof p.source === 'string' && !p.source.startsWith('./')) {
      fail(`marketplace.json: plugin "${id}" source "${p.source}" must start with "./" (and may not use "../")`);
    }
    if (!p.version) warn(`marketplace.json: plugin "${id}" has no "version" — Claude Code falls back to the git SHA and treats every commit as a new release`);

    for (const s of p.skills ?? []) {
      const dir = path.resolve(REPO, s);
      declared.add(dir);
      if (!fs.existsSync(path.join(dir, 'SKILL.md'))) fail(`marketplace.json: plugin "${id}" declares "${s}", which has no SKILL.md`);
    }
  }
}

// Without a declared skills[] there is nothing to check the tree against, so the manifest-vs-tree
// check below would pass by having no opinion. Fail instead of going quiet.
if (manifest && !declared.size) {
  fail('marketplace.json: no plugin entry declares a "skills" array — nothing to check the tree against, and the skills are not grouped into the plugin (AGENTS.md, step 2)');
}

// The trap: entry-level skills[] + strict:false + ANY plugin.json (even metadata-only) makes
// Claude Code report "conflicting manifests" and skip the plugin. Validation passes it; only
// `claude plugin list` after install reveals it.
for (const p of [path.join(REPO, 'plugin.json'), path.join(REPO, '.claude-plugin', 'plugin.json')]) {
  if (fs.existsSync(p)) fail(`${rel(p)} exists — with entry-level "skills" this produces "conflicting manifests" and the plugin will not load`);
}

// ── skills ──────────────────────────────────────────────────────────────────
const skillsRoot = path.join(REPO, 'skills');
if (!fs.existsSync(skillsRoot)) fail('skills/ is missing');

const skillDirs = fs.existsSync(skillsRoot)
  ? fs
      .readdirSync(skillsRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => path.join(skillsRoot, e.name))
      .sort()
  : [];

if (!skillDirs.length) fail('skills/ contains no skill directories');

const walk = (dir, acc = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.git')) continue;
    const p = path.join(dir, e.name);
    const st = fs.statSync(p);
    st.isDirectory() ? walk(p, acc) : acc.push(p);
  }
  return acc;
};

/** Enough YAML for skill frontmatter: top-level scalars plus folded/literal block scalars. */
function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!m) return null;
  const out = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.startsWith('#') || /^\s/.test(line)) continue;
    const k = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!k) continue;
    let value = k[2].trim();
    // A block scalar (`>`, `>-`, `|-`, …) carries its value on the indented lines below. Reading
    // it matters for the one field it is normally used on: without this the value parses as the
    // two-character indicator and every length check below measures the indicator, not the text.
    if (/^[>|][+-]?\d*[+-]?$/.test(value)) {
      const folded = value[0] === '>';
      const body = [];
      while (i + 1 < lines.length && (/^\s/.test(lines[i + 1]) || !lines[i + 1].trim())) {
        body.push(lines[++i].trim());
      }
      value = (folded ? body.join(' ') : body.join('\n')).trim();
    } else {
      value = value.replace(/^["'](.*)["']$/, '$1');
    }
    out[k[1]] = value;
  }
  return out;
}

for (const dir of skillDirs) {
  const name = path.basename(dir);
  const skillMd = path.join(dir, 'SKILL.md');

  if (!fs.existsSync(skillMd)) {
    fail(`skills/${name}: no SKILL.md`);
    continue;
  }
  if (manifest && !declared.has(dir)) {
    fail(`skills/${name} is not listed in any plugin's "skills" array in marketplace.json`);
  }

  const reserved = RESERVED.filter((w) => name.includes(w));
  if (reserved.length) {
    fail(`skills/${name}: the name contains the reserved word "${reserved.join('", "')}" — claude.ai and /v1/skills reject the bundle on the name alone`);
  }

  const text = fs.readFileSync(skillMd, 'utf8');
  const fm = frontmatter(text);

  if (!fm) {
    // Malformed YAML does not error at load time — the body loads with empty metadata and the
    // skill simply never triggers on its own. This is the one failure worth failing CI over.
    fail(`skills/${name}/SKILL.md: no parseable frontmatter block`);
  } else {
    if (!fm.name) fail(`skills/${name}/SKILL.md: no "name"`);
    else if (fm.name !== name) fail(`skills/${name}/SKILL.md: name "${fm.name}" does not match its directory`);
    if (!fm.description) fail(`skills/${name}/SKILL.md: no "description" — the skill has no routing surface`);
    else if (fm.description.length > 1024) fail(`skills/${name}/SKILL.md: description is ${fm.description.length} chars, over the 1024 limit`);
    else if (fm.description.length > 800) warn(`skills/${name}/SKILL.md: description is ${fm.description.length} chars — close to the 1024 limit`);
    if (fm.version) fail(`skills/${name}/SKILL.md: top-level "version" is not in the Agent Skills standard — nest it under "metadata"`);
  }

  const lines = text.split(/\r?\n/).length;
  if (lines > 500) fail(`skills/${name}/SKILL.md is ${lines} lines, over the 500-line ceiling`);

  // Links resolve, including the ones carrying an anchor — the fragment is stripped, but the file
  // on the left of it still has to exist. Deep links into a reference are exactly what rots when
  // a reference is renamed, so excluding them from the capture would blind the check.
  for (const f of walk(dir).filter((p) => p.endsWith('.md'))) {
    const body = fs.readFileSync(f, 'utf8');
    for (const [, raw] of body.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      if (/^(https?:|mailto:|\$\{)/.test(raw)) continue;
      const href = raw.replace(/[?#].*$/, '');
      if (!href) continue; // a bare "#anchor" — same-file, nothing to resolve
      if (!fs.existsSync(path.resolve(path.dirname(f), href))) fail(`${rel(f)}: broken link "${raw}"`);
    }
    // Only inside fenced blocks — a skill is allowed to *document* the broken form in prose,
    // and this repo's own review skill does exactly that.
    for (const [, fence] of body.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)) {
      if (/\$\{CLAUDE_SKILL_DIR:-/.test(fence)) {
        fail(`${rel(f)}: a fenced command uses "\${CLAUDE_SKILL_DIR:-…}" — not a shell variable, so the default never matches and expands literally`);
      }
      if (/\$CLAUDE_SKILL_DIR(?![A-Z_{])/.test(fence)) {
        fail(`${rel(f)}: a fenced command uses "$CLAUDE_SKILL_DIR" — only the braced "\${CLAUDE_SKILL_DIR}" is substituted; the bare form expands to nothing`);
      }
    }
  }
}

// ── portability ─────────────────────────────────────────────────────────────
// Every text file that ships or that CI runs, not just the markdown inside a skill: a
// machine-specific path is likeliest to be pasted into a script while debugging, and scripts were
// the one place the earlier version of this scan could not see.
const TEXT = new Set(['.md', '.mjs', '.js', '.cjs', '.json', '.sh', '.py', '.txt', '.yml', '.yaml']);
const portabilityFiles = [
  ...skillDirs.flatMap((d) => walk(d)),
  ...['README.md', 'AGENTS.md', 'LICENSE'].map((f) => path.join(REPO, f)),
  ...(fs.existsSync(path.join(REPO, 'scripts')) ? walk(path.join(REPO, 'scripts')) : []),
  ...(fs.existsSync(path.join(REPO, '.github')) ? walk(path.join(REPO, '.github')) : []),
].filter((f) => fs.existsSync(f) && (TEXT.has(path.extname(f)) || path.basename(f) === 'LICENSE'));

for (const f of new Set(portabilityFiles)) {
  const body = fs.readFileSync(f, 'utf8');
  for (const [, m] of body.matchAll(/(?:^|[\s(`"'])((?:\/(?:home|Users|workspaces|root)|[A-Za-z]:\\)[^\s)`"']*)/g)) {
    fail(`${rel(f)}: hardcoded absolute path "${m}"`);
  }
}

// ── report ──────────────────────────────────────────────────────────────────
for (const w of warnings) console.log(`⚠ ${w}`);
for (const e of errors) console.log(`✗ ${e}`);

if (errors.length) {
  console.log(`\n${errors.length} error${errors.length === 1 ? '' : 's'}, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}`);
  process.exit(1);
}
console.log(`✓ ${skillDirs.length} skill${skillDirs.length === 1 ? '' : 's'}, manifest agrees with the tree${warnings.length ? `, ${warnings.length} warning(s)` : ''}`);
