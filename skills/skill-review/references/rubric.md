# Rubric: scoring a skill

Ten dimensions. Score each **0–4**, quote the evidence, name the two lowest as the plan's headline changes. A verifier agent can score a skill from this file alone — that is the point of a rubric ([rules.md](rules.md) shift 6).

Scale anchors are given at 0, 2, and 4; 1 and 3 are the in-betweens. Score what the bundle *is*, not what the author meant.

Dimensions 1–7 map to the six shifts. 8 and 9 come from the post's "Skills" paragraph and its opening argument about conflict. 10 is platform mechanics the post does not cover.

---

## 1. Trigger quality — the `description`

*The only text paid for in every session. It has one job: route correctly.*

- **0** — Missing, or a restatement of the skill's name. Cannot distinguish this skill from three others.
- **2** — Says what the skill does but not when to reach for it, or reads as a summary of the body.
- **4** — WHAT plus WHEN, in the user's vocabulary rather than the implementation's, with the near-miss cases it should *not* catch implicitly excluded. Survives the routing test in [evaluation.md](evaluation.md).

Evidence: the description verbatim, its length, and — if rewritten — a routing result.

## 2. Judgement over rules — over-constraining

*Shift 1. Absolutes were priced for models that needed them.*

- **0** — Dense prohibitions, stacked emphasis (`NEVER` / `CRITICAL` / **bold** on the same rule), numeric style caps, blanket bans on categories of output.
- **2** — A handful of absolutes, most defensible, some clearly inherited caution.
- **4** — Constraints are criteria Claude can evaluate against what is in front of it. The absolutes that remain guard irreversible harm and would survive [keep-test.md](keep-test.md).

Script signal: `over-constrained`, and the constraint-density quotes — both counts. The headline number sees shouted markers; the second count catches the same instruction in a quieter font (`**never translate the body**`, "do not skip"). A low headline density is not evidence of judgement, only of typography.

Do not score density alone. One `NEVER` protecting production data is a 4; six softly-worded prohibitions of stylistic choices is a 1.

## 3. Interface over examples

*Shift 2. Examples constrain the exploration space.*

- **0** — Multi-scenario walkthroughs; three variants of the same call; long sample outputs; a script whose flags are documented only by a prose example of one invocation.
- **2** — Examples earn their place but repeat each other, or demonstrate an invariant that could simply be stated.
- **4** — Affordances carry the meaning: enumerated legal values, self-describing parameter names, stated invariants, a real `--help`. Examples that remain encode a format contract or a non-obvious layout — the things that cannot be named.

Script signal: `example-heavy`, long fenced blocks.

## 4. Tier placement — progressive disclosure

*Shift 3. Length is not the problem; length in the always-loaded tier is.*

- **0** — One monolithic `SKILL.md`, no references, edge cases and exhaustive tables inline.
- **2** — References exist but the body still carries depth that only one branch needs, or a reference nothing points at.
- **4** — `SKILL.md` is a router under 500 lines. Every line in it is needed on *every* invocation; everything else is one hop away and named at its trigger point.

Script signals: `skill-md-too-long`, `front-loaded`, `unreachable-files`, `nesting-too-deep`.

## 5. Single source of truth

*Shift 4. Two copies drift, and once they disagree the conflict is manufactured.*

- **0** — The same rule in `SKILL.md`, a reference, and a script header; or a byte-identical duplicate of the whole skill in another root.
- **2** — A summary of a reference sits directly above the link to it.
- **4** — Each instruction appears once, at the point of use. Script usage lives in the script.

Script signal: the repetition clusters, and `⧉ duplicated at` in `--all` mode.

## 6. No memory rituals

*Shift 5. Session continuity is the harness's job now.*

- **0** — The skill instructs anyone to append to `CLAUDE.md`, press `#`, or maintain a cache/decision log whose only reader is the next session.
- **2** — Bookkeeping that has a real consumer but is heavier than the consumer needs.
- **4** — Durable facts live in the repo (ADRs, specs, code). Artifacts produced are ones humans read.

A plan file or a report is not this anti-pattern. The tell is state kept purely so context survives.

## 7. Reference richness

*Shift 6. Prose describing a precise thing is a lossy encoding of it.*

- **0** — Long prose specifications of things that exist as files; hand-copied snippets that will drift; taste described in adjectives.
- **2** — Points at the repo, but describes formats and conventions it could simply cite.
- **4** — Points at code, tests, schemas, artifacts, and rubrics. Where taste is the subject, a rubric exists.

Script signal: the rich-reference pointer count, and whether those paths still exist. A count of zero is the one number here worth hand-checking before it becomes a score — the scan reads paths out of prose, so a pointer written in a shape it does not recognize is missing from the count but present in the skill.

## 8. Particularity

*"It's best when skills encode particular opinions, knowledge, or best practices that are particular to you, your team, or product."*

- **0** — Generic engineering advice a model already knows. Actively harmful: it dilutes the specific content beside it.
- **2** — Real local knowledge diluted by preamble explaining the domain.
- **4** — Almost every line is something Claude could not have known: this repo's gotchas, this team's opinions, this product's quirks.

The sharpest question for this dimension: *delete this paragraph — would a competent session get the same answer anyway?* If yes, it scores 0 regardless of how well written it is.

If the skill's domain is unfamiliar to you, you cannot judge particularity. Do a blind-spot pass first — ask what a practitioner in this domain would consider non-obvious — or say in the plan that this dimension was not scored, rather than guessing.

## 9. Coherence

*The post's opening cost: conflicting messages Claude must reconcile before acting.*

- **0** — Internal contradiction, or a rule that fights `CLAUDE.md`, a sibling skill, or the harness's own defaults.
- **2** — No contradiction, but overlapping authority with another skill over the same decision.
- **4** — Consistent within itself and with everything else loaded alongside it. Where it overrides a general rule, it says so explicitly.

Requires reading whatever is loaded alongside the skill: project and personal `CLAUDE.md`, `AGENTS.md`, sibling skills in every root, and the harness's own defaults. Cheap version: grep the other skill roots for this skill's own emphatic rules. If the skill is installed standalone with nothing alongside it, score the internal half only and say so — that half needs no repo at all, and it catches the worst defects.

## 10. Mechanical health

*Blocking, not scored on taste. Any failure here is fixed first — see [frontmatter.md](frontmatter.md).*

- **0** — Invalid or absent frontmatter, `name` mismatched to its directory, broken reference links, scripts that do not exist or do not run.
- **2** — Valid but non-portable: hardcoded absolute paths, backslashes, an over-long description at risk of listing truncation.
- **4** — Valid, portable, every link resolves, every script runs and prints usable `--help`.

---

## Recording the score

In the plan, one row per dimension: dimension, score, the quoted evidence, and the change id that addresses it. A dimension scoring 3 or 4 with no change is a legitimate row — say so, so the next review does not relitigate it.

Sum for a headline number if you want one, but the sum is not the finding. Two dimensions at 0 with everything else at 4 is a much better skill than everything at 2, and gets a much shorter plan.
