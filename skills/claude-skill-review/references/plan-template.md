# Plan format

A plan is a file so a human can read and reject it before anything changes, and it is **read cold by an executor with none of your context**. Everything it needs is in the file: the current text, the replacement text, the verification command, and the conditions to stop under. If the executor has to go and work something out, the plan is not finished.

This is a format contract, so the skeleton below is literal — copy it and fill it in. Drop sections that are genuinely empty; say *"none"* rather than deleting the heading when the emptiness is itself informative.

Write it to `.claude/plans/skill-review/<skill-name>-<YYYY-MM-DD>.md`, unless the repo already has an established home for working documents — if it does, use that and name it in the report. Never write into a directory another skill or tool owns, and if the skill under review is not inside a repo at all, put the plan beside it and say so. Creating a file in someone's repository is worth one sentence in the report; it should not be a discovery.

Also write a `README.md` next to the plans: one row per plan — skill, date, verdict, status, plan path — plus a short *Considered and rejected* list of skills you looked at and chose not to plan for.

---

```markdown
# Skill review: <skill-name>

**Skill:** `<path/to/skill-dir>`
**Reviewed at:** `<git rev-parse --short HEAD>` on <YYYY-MM-DD>
**Verdict:** <one sentence — what this skill's real problem is>
**Effort:** <S | M | L>  ·  **Risk:** <low | medium | high>

## Status

- [ ] Not started
- Applied at: <commit, filled by the executor>
- Behaviour gate: <not run | passed | regressed — see Evaluation>

## Drift check

Before changing anything, verify the files are as reviewed:

| File | sha256 (first 12) | Lines |
|---|---|---|
| `SKILL.md` | `<hash>` | <n> |
| `references/<x>.md` | `<hash>` | <n> |

`sha256sum <file> | cut -c1-12` (macOS: `shasum -a 256 <file> | cut -c1-12`). On mismatch:
**stop**, report which file drifted, do not guess whether the change still applies.

## Why this matters

<2–5 sentences. What the skill costs or gets wrong today, in concrete terms: tokens paid
per session, a decision it pushes Claude toward that is wrong here, a reference nothing
loads. Not "it is too long."*>

## Scorecard

| Dimension | Score | Evidence | Addressed by |
|---|---|---|---|
| Trigger quality | 2/4 | `SKILL.md:2` — "<quote>" | C1 |
| Judgement over rules | … | … | … |
| … | … | … | — (already good) |

## Baseline

Audit output at review time, verbatim:

```
<paste `node .../skill-audit.mjs <dir>` output>
```

Behaviour baseline: <the scenarios from evaluation.md and what the current skill does on
them, or "not captured — <why>">

## Changes

### C1 — <imperative title>

- **Shift:** <1–6, or "mechanical">
- **Action:** convert | demote | relocate | delete | rewrite | add
- **File:** `<path>` lines <n>–<m>

**Current text** (verbatim, so the executor can match it):

```
<exact current text>
```

**Replace with:**

```
<exact new text — not a description of the new text>
```

**Why:** <one or two sentences, citing the rule from references/rules.md>

**Verify:** `<command>` → `<expected observable result>`

### C2 — …

<Order changes by the apply order in execute.md: mechanical, then additive, then
subtractive, then the description. Number them in that order so the executor can
work top to bottom.>

## Considered and kept

| Text | Test it passed | Decision |
|---|---|---|
| `SKILL.md:41` "NEVER commit to main" | Irreversibility | Keep absolute, keep emphasis |
| `references/x.md:12` "run the migration first" | Non-inferability | Keep as a fact, drop "ALWAYS" |

## Cross-skill notes

<Duplicate copies in other roots, overlapping triggers, rules that conflict with
CLAUDE.md or a sibling skill. Name the affected paths. If the fix belongs to another
skill's plan, say which — do not fix it here.>

## Done criteria

Machine-checkable. Each line is a command and its expected result.

Prefer `--flags` over reaching into `--json` with `jq`. A `jq` path that names a key which
does not exist prints `0` rather than failing, so `jq '.references.broken | length'` = 0 is
a gate that passes on every skill forever — including one whose links are all broken. A
gate that cannot fail is worse than no gate, because the plan claims it was checked.

- [ ] `node <audit> <dir> --flags` no longer lists `front-loaded`
- [ ] `wc -l < SKILL.md` ≤ 200
- [ ] `node <audit> <dir> --flags` lists neither `broken-reference-links` nor `unreachable-files`
- [ ] no content lost: every line removed from `SKILL.md` appears in the diff as added
      elsewhere, or is listed in Changes as a deliberate deletion
- [ ] `git diff --stat` touches only `<skill-dir>`

## STOP conditions

Stop and report instead of proceeding if:

- a drift-check hash does not match
- the exact "Current text" of a change is not found, or is found more than once
- applying a change would leave a reference unlinked from `SKILL.md`
- the behaviour gate regresses (see Evaluation)
- the change would touch a file outside `<skill-dir>`
- the skill turns out to be a copy shadowing a source of truth elsewhere

## Rollback

`git checkout -- <skill-dir>` restores everything. Nothing outside that directory is
touched, and nothing is committed — the user reviews `git diff`.

## Evaluation

<Which gate applies, from references/evaluation.md: routing test for a rewritten
description, cold-read comprehension for a restructure, A/B for a deletion of substance.
Name the scenarios here so the executor can run them.>

## Next review

<What this pass deliberately left: dimensions not scored, changes deferred, questions for
a human.>
```

---

## Two rules about writing the plan

**Inline the current text, do not reference it.** The executor matching an exact string it can see is a deterministic edit. The executor being told "tighten the constraints section" is a second, unreviewed judgement call.

**A change with no verify line is not a change, it is a wish.** Where the effect is genuinely not machine-checkable — a rewritten paragraph reading better — say so and put it behind the cold-read gate instead of inventing a command that proves nothing.
