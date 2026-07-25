#!/usr/bin/env node
// Measures a skill against the mechanical parts of the Claude 5 context-engineering
// rules. Facts only — no verdicts. The judgment calls belong to the reviewing agent.
//
//   node skill-audit.mjs <skill-dir> [--json] [--repo <root>]
//   node skill-audit.mjs --all [.claude/skills .agents/skills ...] [--json]

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n, d) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : d);
const positional = argv.filter((a, i) => !a.startsWith('--') && !['--repo'].includes(argv[i - 1]));

const AS_JSON = flag('--json');
const REPO = path.resolve(opt('--repo', process.cwd()));

// Skills live in three kinds of place: this repo, the user's home, and an installed
// plugin. Only the first is resolvable against a repo root, so `~` is expanded here
// rather than left to the shell — nothing quotes these paths for us.
const expandHome = (p) => (p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : path.resolve(REPO, p));
const short = (p) => {
  const rel = path.relative(REPO, p);
  if (!rel.startsWith('..')) return rel;
  return p.startsWith(os.homedir()) ? `~${p.slice(os.homedir().length)}` : p;
};
const DEFAULT_ROOTS = ['.claude/skills', '~/.claude/skills', '.agents/skills'];


// ── thresholds ────────────────────────────────────────────────────────────────
// Signals, not laws. Every one of them has a legitimate exception; the reviewing
// agent decides. See references/rubric.md for how to weigh them.
const T = {
  skillMdLines: 500,        // official ceiling
  upfrontRatio: 0.6,        // share of skill prose sitting in SKILL.md
  upfrontRatioMinLines: 150,// below this a skill is small enough to be one file
  directivesPer100: 6,      // hard-directive density
  descriptionChars: 1024,   // frontmatter ceiling
  refDepth: 1,              // references/topic.md, not references/a/b.md
  longExampleLines: 25,     // a worked example this long constrains more than it teaches
};

const DIRECTIVES = [
  ['NEVER', /\bNEVER\b/g],
  ['ALWAYS', /\bALWAYS\b/g],
  ['MUST', /\bMUST(?:\s+NOT)?\b/g],
  ['DO NOT', /\bDO\s+NOT\b|\bDON'T\b(?=[^a-z])/g],
  ['CRITICAL', /\bCRITICAL\b/g],
  ['IMPORTANT', /\bIMPORTANT\b/g],
  ['REQUIRED', /\bREQUIRED\b|\bMANDATORY\b/g],
  ['FORBIDDEN', /\bFORBIDDEN\b|\bPROHIBITED\b|\bUNDER NO CIRCUMSTANCES\b/g],
];

// Rich reference = a pointer to something executable/renderable rather than prose.
const RICH_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|cs|java|rb|php|sql|html|css|json|ya?ml|toml|proto|graphql|test\.\w+|spec\.\w+)$/i;
// A rubric or spec written in markdown is the post's own example of the shift —
// "describing what good looks like" → a rubric a verifier agent scores against —
// so it counts, while ordinary prose does not. Keyed on path shape, not extension.
const RICH_MD = /(^|[/\-_.])(_?rubrics?|schemas?|specs?|contracts?)([/\-_.]|\.mdx?$|\.txt$)/i;
const isRich = (p) => RICH_EXT.test(p) || (/\.(mdx?|txt)$/i.test(p) && RICH_MD.test(p));

// A rule announces itself by shape, not just by wording. A bold span opening a line
// or a bullet is a rule; the same words mid-sentence are usually narration ("it never
// opens a SKILL.md" describes a tool, it does not constrain anyone). Matching shape is
// what keeps this count worth reading — `(?!-)` drops "always-loaded" and its kin.
const SOFT_DIRECTIVES = [
  ['bold rule', /^\s*(?:[-*+]\s+|\d+\.\s+)?\*\*[^*\n]*\b(?:never|always|must|don't|do not|no)\b(?!-)[^*\n]*\*\*/i],
  ['imperative', /(?:^|\.\s+)(?:Do not|Don't|Never)\s+\w+/],
  ['absolute', /\bnon-negotiable\b|\bunder no circumstances\b|\bat all times\b/i],
];

const USAGE = `
skill-audit — measure one skill, or rank every skill in a repo.

  skill-audit.mjs <skill-dir|SKILL.md> [--json] [--repo <root>]
  skill-audit.mjs --all [roots…] [--json] [--repo <root>]

  <skill-dir>   the skill's directory, or its SKILL.md
  --all         find every skill under the given roots and print a ranked table.
                Default roots: ${DEFAULT_ROOTS.join(', ')}.
                Any directory containing a SKILL.md counts, at any depth, so
                namespaced (.claude/skills/<group>/<skill>) and plugin layouts are
                found — pass a marketplace root and it will reach the skills inside.
                The roots actually searched are printed in the header.
  --json        full structured result — every number, quote, and flag
  --flags       one flag id per line, nothing else — for a plan's Done criteria,
                so no gate has to reach into --json for a key that may move
  --repo <root> resolve repo-relative paths against this root (default: cwd)

Sections of the report, and the tier each measures:

  SIZE                description = paid every session · SKILL.md = paid on trigger
                      references = paid only when opened.  "upfront ratio" is the
                      share of the bundle's prose sitting in SKILL.md.
  FRONTMATTER         validity against the open standard: name kebab-case and equal
                      to the directory, description present and under 1024 chars.
  CONSTRAINT DENSITY  lines carrying NEVER / ALWAYS / MUST / DO NOT / CRITICAL /
                      IMPORTANT / REQUIRED / FORBIDDEN, quoted with file:line.
                      Rules written quietly — a bold span opening a line, a
                      sentence-initial "Do not" — are listed under a second,
                      separate count so a low headline number is not read as
                      judgement when the rules are merely whispered.
  REPETITION          7-word passages appearing in two or more places *within this
                      bundle*. Cross-skill and CLAUDE.md overlap is not measured.
  PROGRESSIVE         reference sizes; markdown links that do not resolve; files
   DISCLOSURE         nothing links to or names; nesting depth.
  EXAMPLES            fenced-block share of SKILL.md, and blocks over 25 lines.
  RICH REFERENCES     pointers to code, tests, schemas, rubrics, artifacts — bundled
                      or out in the repo — plus any path named in prose that is not
                      there. A rubric counts even in markdown; ordinary prose does not.
  FLAGS               each tagged with the shift it belongs to.

Flags it can raise (signals for a reviewer, never verdicts):

  skill-md-too-long      SKILL.md over ${T.skillMdLines} lines
  front-loaded           over ${Math.round(T.upfrontRatio * 100)}% of prose upfront, in a skill over ${T.upfrontRatioMinLines} lines
  over-constrained       more than ${T.directivesPer100} directive lines per 100 prose lines
  example-heavy          a fenced block over ${T.longExampleLines} lines, or examples dominating
  broken-reference-links a markdown link that does not resolve
  unreachable-files      a bundled file nothing links to or names
  nesting-too-deep       references deeper than references/topic.md
  frontmatter-invalid    see FRONTMATTER
  prose-only             no pointers to code, tests, schemas, or artifacts

Thresholds are signals with legitimate exceptions, not laws. Facts only — this
script never decides what to change. See references/rubric.md for the weighing.
`.trim();

if (flag('--help') || flag('-h')) { console.log(USAGE); process.exit(0); }


// Symlinked reference directories are a normal way to share one file between skills —
// and this skill's own sweep advice tells people to create them — so they are followed,
// with a realpath guard for cycles. An unreadable entry is reported, never fatal: an
// audit that aborts on one odd file tells the reviewer nothing about the other nine.
const walk = (dir, acc = [], seen = new Set()) => {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return acc; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name.startsWith('.git')) continue;
    const p = path.join(dir, e.name);
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) {
      let st;
      try { st = fs.statSync(p); } catch { continue; }        // dangling link
      isDir = st.isDirectory();
      if (isDir) {
        const real = fs.realpathSync(p);
        if (seen.has(real)) continue;
        seen.add(real);
      }
    }
    isDir ? walk(p, acc, seen) : acc.push(p);
  }
  return acc;
};

const tokens = (s) => Math.round(s.length / 4); // ~4 chars/token, approximate
const words = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/** Split a markdown file into prose lines and fenced-code lines. */
function splitFences(text) {
  const prose = [], code = [];
  let inFence = false, fenceLen = 0, current = null;
  const blocks = [];
  text.split('\n').forEach((line, i) => {
    const m = line.match(/^\s*(`{3,}|~{3,})/);
    if (m && !inFence) {
      inFence = true; fenceLen = m[1].length; current = { start: i + 1, lines: 0 };
      code.push({ n: i + 1, line }); return;
    }
    if (m && inFence && m[1].length >= fenceLen) {
      inFence = false; current.end = i + 1; blocks.push(current); current = null;
      code.push({ n: i + 1, line }); return;
    }
    (inFence ? code : prose).push({ n: i + 1, line });
    if (inFence && current) current.lines++;
  });
  if (current) { current.end = text.split('\n').length; blocks.push(current); }
  return { prose, code, blocks };
}

function parseFrontmatter(text) {
  if (!text.startsWith('---')) return { present: false, fields: {}, raw: '', errors: ['no YAML frontmatter'] };
  const end = text.indexOf('\n---', 3);
  if (end < 0) return { present: false, fields: {}, raw: '', errors: ['frontmatter never closed'] };
  const raw = text.slice(4, end);
  const fields = {}; const errors = [];
  let key = null;
  for (const line of raw.split('\n')) {
    if (/^\s+/.test(line) && key) { fields[key] = String(fields[key] ?? '') + ' ' + line.trim(); continue; }
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (m) { key = m[1]; fields[key] = m[2]; }
  }
  return { present: true, fields, raw, errors, endLine: text.slice(0, end).split('\n').length + 1 };
}

/** Repeated instruction detection: normalized 7-word shingles seen in 2+ places. */
function findRepetition(files) {
  const seen = new Map();
  for (const f of files) {
    if (!f.rel.endsWith('.md')) continue;
    for (const { n, line } of f.split.prose) {
      const norm = line.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
      const w = norm.split(' ').filter(Boolean);
      if (w.length < 7) continue;
      for (let i = 0; i + 7 <= w.length; i++) {
        const key = w.slice(i, i + 7).join(' ');
        if (!seen.has(key)) seen.set(key, []);
        const hits = seen.get(key);
        if (!hits.some((h) => h.rel === f.rel && Math.abs(h.n - n) < 3)) hits.push({ rel: f.rel, n, line: line.trim() });
      }
    }
  }
  const clusters = [];
  const claimed = new Set();
  for (const [key, hits] of [...seen.entries()].sort((a, b) => b[1].length - a[1].length)) {
    if (hits.length < 2) continue;
    const sig = hits.map((h) => `${h.rel}:${h.n}`).join('|');
    if (claimed.has(sig)) continue;
    claimed.add(sig);
    if (clusters.some((c) => c.hits.every((h, i) => hits[i] && h.rel === hits[i].rel && Math.abs(h.n - hits[i].n) < 5))) continue;
    clusters.push({ phrase: key, hits });
  }
  return clusters.slice(0, 12);
}

function auditSkill(skillDir) {
  let abs = expandHome(skillDir);
  if (path.basename(abs) === 'SKILL.md') abs = path.dirname(abs);   // documented argument form
  if (!fs.existsSync(abs)) throw new Error(`${skillDir} does not exist — pass the skill's directory or its SKILL.md`);
  const real = fs.realpathSync(abs);
  const skillMdPath = path.join(real, 'SKILL.md');
  if (!fs.existsSync(skillMdPath)) throw new Error(`no SKILL.md in ${short(real)} — pass the skill's directory or its SKILL.md`);

  const unreadable = [];
  const all = walk(real).flatMap((p) => {
    let text;
    try { text = fs.readFileSync(p, 'utf8'); } catch (e) { unreadable.push({ rel: path.relative(real, p), error: e.code ?? e.message }); return []; }
    return [{ abs: p, rel: path.relative(real, p), text, split: splitFences(text) }];
  });

  const skillMd = all.find((f) => f.rel === 'SKILL.md');
  const fm = parseFrontmatter(skillMd.text);
  const body = skillMd.text.slice(fm.present ? skillMd.text.indexOf('\n---', 3) + 4 : 0);

  const mdFiles = all.filter((f) => f.rel.endsWith('.md'));
  const refFiles = mdFiles.filter((f) => f.rel !== 'SKILL.md');
  const scriptFiles = all.filter((f) => /^(scripts|bin)\//.test(f.rel));
  const assetFiles = all.filter((f) => !f.rel.endsWith('.md') && !/^(scripts|bin)\//.test(f.rel));

  const upfrontWords = words(body);
  const deferredWords = refFiles.reduce((a, f) => a + words(f.text), 0);
  const upfrontRatio = upfrontWords + deferredWords ? upfrontWords / (upfrontWords + deferredWords) : 1;

  // ── constraint density ──
  // One entry per line, however many markers it carries: five markers on one sentence
  // is one over-constrained sentence to read, not five findings.
  const byLine = new Map();
  const byKind = {};
  let directiveTotal = 0;
  for (const f of mdFiles) {
    for (const { n, line } of f.split.prose) {
      for (const [kind, re] of DIRECTIVES) {
        const m = line.match(new RegExp(re.source, 'g'));
        if (!m) continue;
        byKind[kind] = (byKind[kind] ?? 0) + m.length;
        directiveTotal += m.length;
        const key = `${f.rel}:${n}`;
        if (!byLine.has(key)) byLine.set(key, { file: f.rel, line: n, kinds: [], text: line.trim().slice(0, 160) });
        byLine.get(key).kinds.push(kind);
      }
    }
  }
  const directiveHits = [...byLine.values()];
  const proseLines = mdFiles.reduce((a, f) => a + f.split.prose.filter((l) => l.line.trim()).length, 0);
  const directivesPer100 = proseLines ? (directiveHits.length / proseLines) * 100 : 0;

  // The shouted markers above are the post's own signal, and the threshold is
  // calibrated against them. A bolded or sentence-case prohibition — "**never
  // translate the body**", "do not skip" — is the same instruction in a quieter
  // font. Counted, but kept out of the headline number so it cannot move a
  // threshold tuned for the loud form, and so a low density is never read as
  // evidence of judgement when the rules are merely whispered.
  const softByLine = new Map();
  for (const f of mdFiles) {
    for (const { n, line } of f.split.prose) {
      const key = `${f.rel}:${n}`;
      if (byLine.has(key)) continue; // already counted loudly on this line
      for (const [kind, re] of SOFT_DIRECTIVES) {
        if (!new RegExp(re.source, re.flags).test(line)) continue;
        if (!softByLine.has(key)) softByLine.set(key, { file: f.rel, line: n, kinds: [], text: line.trim().slice(0, 160) });
        softByLine.get(key).kinds.push(kind);
      }
    }
  }
  const softHits = [...softByLine.values()];

  // ── progressive disclosure ──
  // Two strengths of pointer, and the difference matters:
  //   a markdown link is a promise      → if it does not resolve, that is a defect
  //   a path named in prose or a fence  → makes a file discoverable, promises nothing
  // Conflating them reports every `references/topic.md` written as an illustration as a
  // broken link. Only links are checked for breakage; mentions only confer reachability.
  const MD_LINK = /\[[^\]]*\]\(([^)\s]+)\)/g;
  // `<>` belong in the backticked class: a templated path like `personas/_rubrics/<id>.md`
  // is how skills write a family of files, and without them the whole mention was missed.
  const PATH_MENTION = /`([\w.@$~{}<>:+-]*\/[\w./@$~{}<>:+-]+)`|(?:^|[\s(])((?:\.{0,2}\/)?(?:[\w.@-]+\/)+[\w.@-]+\.[a-z0-9]{1,5})(?=[\s,.;:)\]]|$)/gim;

  // `real + sep`, not `real`: a sibling skill named `aspireify` is not inside `aspire/`.
  const inBundle = (p) => p === real || p.startsWith(real + path.sep);
  const lineOf = (text, index) => text.slice(0, index).split('\n').length;

  const linked = new Set(); const mentioned = new Set(); const broken = []; const external = [];
  // `raw` keeps the path as written when `clean` has been truncated at a templated
  // segment: `personas/_rubrics/<id>.md` points at a real directory through a
  // placeholder leaf, and it is the leaf that says "rubric".
  const noteExternal = (from, clean, raw = clean) => {
    const home = clean.startsWith('~/') ? path.join(os.homedir(), clean.slice(2)) : null;
    const abs = clean.startsWith('/');
    const resolved = home ?? (abs ? clean : path.resolve(REPO, clean));
    const exists = fs.existsSync(resolved);
    // A leading slash means a slash-command (`/doctor`) or a runtime scratch file
    // (`/tmp/reply.json`) far more often than a pointer into the repo, and neither is
    // a defect for not existing right now. Keep it only when it resolves.
    if (abs && !exists) return;
    external.push({ from, target: clean, exists, rich: isRich(raw), outsideRepo: !!home || abs });
  };

  for (const f of mdFiles) {
    let m;
    const linkRe = new RegExp(MD_LINK.source, 'g');
    while ((m = linkRe.exec(f.text))) {
      const target = m[1].trim();
      if (!target || /^(https?:|#|mailto:)/.test(target)) continue;
      const clean = target.split('#')[0];
      const resolved = path.resolve(path.dirname(f.abs), clean);
      const exists = fs.existsSync(resolved);
      // A markdown link that resolves nowhere is a fact worth reporting wherever it
      // pointed — a dead route to a sibling skill breaks the same way as a dead
      // reference. Whether it was meant illustratively is the reviewer's call, so the
      // line is quoted alongside it.
      if (!exists) {
        const n = lineOf(f.text, m.index);
        broken.push({ from: f.rel, line: n, target: clean, text: (f.text.split('\n')[n - 1] ?? '').trim().slice(0, 120) });
      } else if (inBundle(resolved)) linked.add(path.relative(real, resolved));
      else noteExternal(f.rel, clean);
    }

    const mentionRe = new RegExp(PATH_MENTION.source, 'gim');
    while ((m = mentionRe.exec(f.text))) {
      // strip a trailing :40 / :40-60 line reference before resolving
      const raw = (m[1] ?? m[2] ?? '').trim().split('#')[0].replace(/:[\d-]+$/, '');
      if (!raw || /^(https?:|mailto:)/.test(raw)) continue;
      // A templated path still names a real ancestor. Truncating at the first
      // placeholder segment keeps `personas/_rubrics/<id>.md` visible as a pointer
      // to `personas/_rubrics/`; discarding it made the whole reference invisible.
      let clean = raw;
      if (/[*?<>{}]/.test(raw)) {
        const parts = raw.split('/');
        clean = parts.slice(0, parts.findIndex((s) => /[*?<>{}]/.test(s))).join('/');
        if (!clean.includes('/')) continue; // a bare `<name>` names nothing checkable
      }
      // a bundle file named anywhere is reachable, wherever the path is written from
      const candidates = [path.resolve(path.dirname(f.abs), clean), path.resolve(real, clean)];
      const hit = candidates.find((c) => inBundle(c) && fs.existsSync(c));
      if (hit) { mentioned.add(path.relative(real, hit)); continue; }
      // Nothing in the bundle. `personas/_rubrics/<id>.md` reads as bundle-relative but
      // resolves at the repo root, and treating it as bundle-only made the pointer
      // invisible. Escalate only when its first segment exists at the root — otherwise
      // an illustrative `references/topic.md` would be reported as a missing repo path.
      const firstSeg = clean.split('/')[0];
      const rootward = !!firstSeg && !firstSeg.startsWith('.') && fs.existsSync(path.resolve(REPO, firstSeg));
      if (rootward || !candidates.some(inBundle)) noteExternal(f.rel, clean, raw);
    }
  }

  // Last resort: a bare basename in the prose is enough for Claude to find the file —
  // scripts are typically invoked inside a fence, wrapped in quotes and ${VAR} expansion
  // that no path regex should try to parse.
  const allProse = mdFiles.map((f) => f.text).join('\n');
  const namedByBasename = (rel) => {
    const base = path.basename(rel);
    return base.length >= 5 && allProse.includes(base);
  };

  const reachable = new Set([...linked, ...mentioned]);
  const orphans = [...refFiles, ...scriptFiles, ...assetFiles]
    .map((f) => f.rel)
    .filter((rel) => !reachable.has(rel) && ![...reachable].some((l) => rel.startsWith(l)) && !namedByBasename(rel));
  const maxDepth = Math.max(0, ...refFiles.map((f) => f.rel.split('/').length - 1));

  // ── examples ──
  const fenceLines = skillMd.split.code.length;
  const longExamples = mdFiles.flatMap((f) =>
    f.split.blocks.filter((b) => b.lines > T.longExampleLines).map((b) => ({ file: f.rel, start: b.start, lines: b.lines }))
  );

  // ── rich references ──
  // A bundled script the body actually invokes is the "prefer code over prose" pattern
  // realized, not an absence of it — count it alongside pointers out into the repo.
  const richPointers = [
    ...external.filter((e) => e.rich && e.exists),
    ...[...scriptFiles, ...assetFiles, ...refFiles]
      .filter((f) => isRich(f.rel) && !orphans.includes(f.rel))
      .map((f) => ({ from: 'SKILL.md', target: f.rel, exists: true, rich: true, inBundle: true })),
  ];

  const frontmatterErrors = [...fm.errors];
  const name = (fm.fields.name ?? '').trim();
  const desc = (fm.fields.description ?? '').trim();
  if (!name) frontmatterErrors.push('missing `name`');
  else if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) frontmatterErrors.push(`\`name\` "${name}" is not kebab-case / >64 chars`);
  if (!desc) frontmatterErrors.push('missing `description`');
  else if (desc.length > T.descriptionChars) frontmatterErrors.push(`\`description\` is ${desc.length} chars (>${T.descriptionChars})`);
  if (name && path.basename(real) !== name) frontmatterErrors.push(`\`name\` "${name}" != directory "${path.basename(real)}"`);

  return {
    skill: path.basename(real),
    path: short(real) || real,
    symlink: abs !== real ? short(abs) : null,
    // Paths named in the skill's prose are resolved against this root. A skill living
    // outside it — a personal or plugin-installed one — cannot have them resolved at
    // all, which reads as "no rich references" unless the report says otherwise.
    repo: REPO,
    outsideRepo: path.relative(REPO, real).startsWith('..'),
    unreadable,
    frontmatter: { fields: fm.fields, descriptionChars: desc.length, descriptionTokens: tokens(desc), errors: frontmatterErrors },
    size: {
      skillMdLines: skillMd.text.split('\n').length,
      skillMdWords: upfrontWords,
      skillMdTokens: tokens(body),
      referenceFiles: refFiles.length,
      referenceWords: deferredWords,
      referenceTokens: refFiles.reduce((a, f) => a + tokens(f.text), 0),
      scriptFiles: scriptFiles.length,
      assetFiles: assetFiles.length,
      upfrontRatio: Number(upfrontRatio.toFixed(2)),
    },
    constraints: {
      total: directiveTotal, lines: directiveHits.length, per100Lines: Number(directivesPer100.toFixed(1)), byKind,
      hits: directiveHits.slice(0, 40),
      soft: { lines: softHits.length, hits: softHits.slice(0, 40) },
    },
    repetition: findRepetition(mdFiles),
    disclosure: {
      linked: [...linked],
      mentionedOnly: [...mentioned].filter((r) => !linked.has(r)),
      broken, orphans, maxDepth,
      references: refFiles.map((f) => ({
        rel: f.rel, words: words(f.text), tokens: tokens(f.text),
        pointer: linked.has(f.rel) ? 'linked' : mentioned.has(f.rel) ? 'mentioned' : 'none',
      })),
    },
    examples: { fencedLinesInSkillMd: fenceLines, shareOfSkillMd: Number((fenceLines / skillMd.text.split('\n').length).toFixed(2)), longExamples },
    richReferences: { pointers: richPointers, count: richPointers.length, externalLinks: external.length, external },
    flags: buildFlags({ skillMd, upfrontRatio, directivesPer100, broken, orphans, maxDepth, frontmatterErrors, richPointers, longExamples, upfrontWords }),
  };
}

function buildFlags(c) {
  const f = [];
  const lines = c.skillMd.text.split('\n').length;
  if (lines > T.skillMdLines) f.push({ id: 'skill-md-too-long', shift: 'upfront-vs-progressive', detail: `SKILL.md is ${lines} lines (>${T.skillMdLines})` });
  if (lines > T.upfrontRatioMinLines && c.upfrontRatio > T.upfrontRatio)
    f.push({ id: 'front-loaded', shift: 'upfront-vs-progressive', detail: `${Math.round(c.upfrontRatio * 100)}% of prose is in SKILL.md — loaded whether needed or not` });
  if (c.directivesPer100 > T.directivesPer100)
    f.push({ id: 'over-constrained', shift: 'rules-vs-judgment', detail: `${c.directivesPer100} hard directives per 100 prose lines (>${T.directivesPer100})` });
  if (c.broken.length) f.push({ id: 'broken-reference-links', shift: 'upfront-vs-progressive', detail: `${c.broken.length} link(s) point at files that do not exist` });
  if (c.orphans.length) f.push({ id: 'unreachable-files', shift: 'upfront-vs-progressive', detail: `${c.orphans.length} file(s) never linked from any markdown — Claude will not find them: ${c.orphans.join(', ')}` });
  if (c.maxDepth > T.refDepth) f.push({ id: 'nesting-too-deep', shift: 'upfront-vs-progressive', detail: `reference nesting depth ${c.maxDepth} (>${T.refDepth})` });
  if (c.frontmatterErrors.length) f.push({ id: 'frontmatter-invalid', shift: 'interface', detail: c.frontmatterErrors.join('; ') });
  if (c.longExamples.length >= 3) f.push({ id: 'example-heavy', shift: 'examples-vs-interfaces', detail: `${c.longExamples.length} worked examples over ${T.longExampleLines} lines` });
  if (!c.richPointers.length && c.upfrontWords > 400)
    f.push({ id: 'prose-only', shift: 'simple-specs-vs-rich-references', detail: 'no pointers to real code, tests, schemas, or artifacts in the repo' });
  return f;
}

// ── rendering ────────────────────────────────────────────────────────────────
const bar = (s) => `\n${'─'.repeat(72)}\n${s}\n${'─'.repeat(72)}`;

function render(a) {
  const L = [];
  L.push(bar(`SKILL  ${a.skill}   ${a.path}${a.symlink ? `  (via symlink ${a.symlink})` : ''}`));
  L.push(`  prose paths resolved against  ${a.repo}`);
  if (a.outsideRepo) L.push('  ⚠ the skill lives outside that root, so repo-relative pointers were not resolved — pass --repo <root> to fix, and read the rich-reference count as unmeasured rather than zero');
  for (const u of a.unreadable) L.push(`  ⚠ skipped ${u.rel}: ${u.error}`);
  L.push('\nSIZE  — what it costs, and when');
  L.push(`  description       ${String(a.frontmatter.descriptionChars).padStart(6)} chars  ~${a.frontmatter.descriptionTokens} tok   ALWAYS LOADED (every session)`);
  L.push(`  SKILL.md          ${String(a.size.skillMdLines).padStart(6)} lines  ${a.size.skillMdWords} words  ~${a.size.skillMdTokens} tok   loaded on trigger`);
  L.push(`  references/       ${String(a.size.referenceFiles).padStart(6)} files  ${a.size.referenceWords} words  ~${a.size.referenceTokens} tok   loaded on demand`);
  L.push(`  scripts/assets    ${String(a.size.scriptFiles).padStart(6)} / ${a.size.assetFiles}`);
  L.push(`  upfront ratio     ${String(Math.round(a.size.upfrontRatio * 100)).padStart(6)}%        of prose sits in SKILL.md`);

  L.push('\nFRONTMATTER');
  for (const [k, v] of Object.entries(a.frontmatter.fields)) L.push(`  ${k}: ${String(v).slice(0, 100)}${String(v).length > 100 ? '…' : ''}`);
  L.push(a.frontmatter.errors.length ? `  ✗ ${a.frontmatter.errors.join('\n  ✗ ')}` : '  ✓ valid');

  L.push(`\nCONSTRAINT DENSITY  — "give Claude rules" → "let Claude use judgement"`);
  L.push(`  ${a.constraints.total} markers on ${a.constraints.lines} lines, ${a.constraints.per100Lines} lines per 100 prose lines`);
  L.push(`  ${Object.entries(a.constraints.byKind).map(([k, v]) => `${k}:${v}`).join('  ') || '  none'}`);
  for (const h of a.constraints.hits.slice(0, 12)) L.push(`    ${h.file}:${h.line}  [${h.kinds.join('+')}]  ${h.text}`);
  if (a.constraints.lines > 12) L.push(`    … ${a.constraints.lines - 12} more lines`);
  L.push(`  quieter prohibitions, not in the count above: ${a.constraints.soft.lines} lines`);
  for (const h of a.constraints.soft.hits.slice(0, 6)) L.push(`    ${h.file}:${h.line}  [${h.kinds.join('+')}]  ${h.text}`);
  if (a.constraints.soft.lines > 6) L.push(`    … ${a.constraints.soft.lines - 6} more lines`);

  L.push(`\nREPETITION  — "repeat yourself" → "say it once, in the right place"`);
  L.push(`  scope: this bundle only. Passages repeated across other skills or CLAUDE.md are invisible here.`);
  if (!a.repetition.length) L.push('  none detected within the bundle');
  for (const c of a.repetition.slice(0, 6)) {
    L.push(`  "${c.phrase}"`);
    for (const h of c.hits) L.push(`    ${h.rel}:${h.n}`);
  }

  L.push(`\nPROGRESSIVE DISCLOSURE  — "put it all upfront" → "load it when needed"`);
  L.push(`  reference files: ${a.disclosure.references.length}   linked: ${a.disclosure.linked.length}   depth: ${a.disclosure.maxDepth}`);
  for (const r of a.disclosure.references)
    L.push(`    ${r.rel.padEnd(46)} ${String(r.words).padStart(6)} words  ~${r.tokens} tok${r.pointer === 'mentioned' ? '   ⚠ named in prose but never linked' : ''}`);
  for (const b of a.disclosure.broken) L.push(`    ✗ dead link: ${b.from}:${b.line} → ${b.target}   « ${b.text} »`);
  for (const o of a.disclosure.orphans) L.push(`    ✗ unreachable (never linked or named): ${o}`);

  L.push(`\nEXAMPLES  — "give Claude examples" → "design interfaces"`);
  L.push(`  fenced lines in SKILL.md: ${a.examples.fencedLinesInSkillMd} (${Math.round(a.examples.shareOfSkillMd * 100)}% of the file)`);
  for (const e of a.examples.longExamples) L.push(`    ${e.file}:${e.start}  ${e.lines}-line block`);

  L.push(`\nRICH REFERENCES  — "simple specs" → "code, tests, artifacts, rubrics"`);
  L.push(`  pointers to code, tests, schemas, artifacts: ${a.richReferences.count}   (${a.richReferences.externalLinks} links leave the bundle)`);
  for (const p of a.richReferences.pointers.slice(0, 10)) L.push(`    ${p.from} → ${p.target}${p.inBundle ? '   (bundled)' : ''}`);
  const missing = [...new Map(a.richReferences.external.filter((e) => !e.exists).map((e) => [e.target, e])).values()];
  for (const e of missing.slice(0, 10)) L.push(`    ✗ path named in prose does not exist: ${e.from} → ${e.target}${e.outsideRepo ? '   (outside the repo)' : ''}`);
  if (missing.length > 10) L.push(`    … ${missing.length - 10} more missing paths`);

  L.push(`\nFLAGS  — signals for the reviewer, not verdicts`);
  if (!a.flags.length) L.push('  none');
  for (const f of a.flags) L.push(`  [${f.shift}] ${f.id}: ${f.detail}`);
  L.push('');
  return L.join('\n');
}

// ── main ─────────────────────────────────────────────────────────────────────
try {
  if (flag('--all')) {
    const roots = positional.length ? positional : DEFAULT_ROOTS;
    const dirs = [], searched = [], absent = [];
    // Any directory holding a SKILL.md is a skill, wherever it sits. Enumerating one
    // level below each root missed namespaced skills and every plugin layout, and
    // reported the subset it did find without saying so — the worst kind of wrong.
    const findSkills = (dir, depth, seen) => {
      if (depth > 8) return;
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      if (entries.some((e) => e.name === 'SKILL.md' && !e.isDirectory())) { dirs.push(dir); return; }
      for (const e of entries) {
        if (e.name === 'node_modules' || e.name.startsWith('.git')) continue;
        const p = path.join(dir, e.name);
        let real;
        try { real = fs.realpathSync(p); } catch { continue; }
        try { if (!fs.statSync(real).isDirectory()) continue; } catch { continue; }
        if (seen.has(real)) continue;
        seen.add(real);
        findSkills(p, depth + 1, seen);
      }
    };
    for (const r of roots) {
      const abs = expandHome(r);
      if (!fs.existsSync(abs)) { absent.push(r); continue; }
      searched.push(short(abs));
      findSkills(abs, 0, new Set());
    }
    const seen = new Map();   // realpath -> result (symlinked twice)
    const byContent = new Map(); // SKILL.md digest -> result (copied twice)
    const results = [];
    for (const d of dirs) {
      const real = fs.realpathSync(d);
      if (seen.has(real)) {
        // reached twice via different roots — record the extra access path, never the canonical one
        const canonical = seen.get(real);
        const rel = short(d);
        if (rel !== canonical.path && !canonical.alsoAt.includes(rel)) canonical.alsoAt.push(rel);
        continue;
      }
      let r;
      try { r = auditSkill(d); } catch (e) { results.push({ skill: path.basename(d), path: d, error: e.message, alsoAt: [] }); continue; }
      r.alsoAt = [];
      const digest = crypto.createHash('sha1').update(fs.readFileSync(path.join(real, 'SKILL.md'))).digest('hex');
      const twin = byContent.get(digest);
      if (twin) { twin.copies = (twin.copies ?? []).concat(short(d)); seen.set(real, twin); continue; }
      byContent.set(digest, r);
      seen.set(real, r);
      results.push(r);
    }
    results.sort((a, b) => (b.flags?.length ?? 0) - (a.flags?.length ?? 0));
    if (AS_JSON) { console.log(JSON.stringify(results, null, 2)); }
    else {
      console.log(bar(`${results.length} skills, most-flagged first`));
      console.log(`  searched: ${searched.join('  ') || '(nothing — every root was absent)'}`);
      if (absent.length) console.log(`  not present, skipped: ${absent.join('  ')}`);
      console.log('\n  flags  lines  up%  dir/100  refs  skill');
      for (const r of results) {
        if (r.error) { console.log(`  ERROR                              ${r.skill}: ${r.error}`); continue; }
        const shared = [r.symlink, ...(r.alsoAt ?? [])].filter(Boolean);
        const mark = r.copies
          ? `  ⧉ duplicated at ${r.copies.join(', ')}`
          : shared.length ? `  ⇄ also at ${shared.join(', ')}` : '';
        console.log(
          `  ${String(r.flags.length).padStart(5)}  ${String(r.size.skillMdLines).padStart(5)}  ${String(Math.round(r.size.upfrontRatio * 100)).padStart(3)}  ${String(r.constraints.per100Lines).padStart(7)}  ${String(r.size.referenceFiles).padStart(4)}  ${r.skill}${mark}`
        );
      }
      const dupes = results.filter((r) => r.copies);
      const linked = results.filter((r) => !r.copies && (r.symlink || r.alsoAt?.length));
      if (dupes.length) console.log(`\n  ⧉ ${dupes.length} skill(s) exist as separate copies in two roots — the same instruction maintained twice.`);
      if (linked.length) console.log(`  ⇄ ${linked.length} skill(s) appear in two roots through a symlink — two paths, one source. Not a finding.`);
      console.log(`\n  flags = signals raised   up% = share of prose loaded upfront   dir/100 = hard directives per 100 prose lines\n`);
    }
  } else {
    const target = positional[0];
    if (!target) { console.error(USAGE); process.exit(2); }
    const a = auditSkill(target);
    if (flag('--flags')) for (const f of a.flags) console.log(f.id);
    else console.log(AS_JSON ? JSON.stringify(a, null, 2) : render(a));
  }
} catch (e) {
  console.error(`skill-audit: ${e.message}`);
  process.exit(1);
}
