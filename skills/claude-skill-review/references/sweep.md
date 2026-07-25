# Sweep: which skill to review first

`sweep` ranks every skill it can find — project, personal, and plugin roots — and recommends a shortlist. It does not write plans. Reviewing 40 skills is not 40 times as valuable as reviewing the right 4.

Run the audit command from step 1 of `SKILL.md` with `--all` instead of a skill directory, and extra roots after it if you want more than the defaults. With no roots given it searches the conventional project, personal, and cross-tool ones and prints which; add a marketplace or plugin root to reach the skills inside it, at whatever depth they sit. `--json` for the full per-skill data.

The output ends in a ranked table: `flags  lines  up%  dir/100  refs  skill`.

## Reading it

**Flags** is a count, not a severity. Sort by it to find candidates, then look at *which* flags — `frontmatter-invalid` on a skill nobody can trigger outranks four structural flags on a skill that works.

**A long `SKILL.md` with zero references** is the highest-yield shape in any repo. The content is usually good; it is all in the wrong tier, and the fix is mechanical relocation rather than judgement about what to cut. Look for this first.

**`⧉ duplicated at <path>`** means the same skill content exists in more than one root. This is a finding in its own right, and it changes what any plan may do: the two copies will drift, edits to the shadow do nothing, and which one loads is not something to rely on. Resolve the duplication — symlink, or delete the copy — before planning content changes to either.

**Zero flags does not mean reviewed.** The script measures structure. Generic content, conflicting rules, and a description that routes onto the wrong prompts are all invisible to it and all cost more than length does.

## Ordering the shortlist

Leverage is roughly: **always-loaded cost × how often the skill loads × how wrong it is.**

- Always-loaded cost is the `description`, paid every session by every skill in the listing.
- Load frequency: `/doctor` has the usage counters and the settings access — ask it. Failing that, look for a `skillUsage` map in your Claude Code config (`~/.claude/.claude.json` on a native install; the location moves between install methods and versions), and check both the bare and the plugin-qualified name, since usage may be recorded under either. Counters are lifetime totals, never windowed. Cross-check against what actually invokes the skill — one referenced from `CLAUDE.md` or another skill loads far more often than its own counter suggests.
- How wrong it is: the flags, plus a two-minute skim for generic content.

Then override the arithmetic in two cases. Anything with `frontmatter-invalid` or `broken-reference-links` goes to the front — those are bugs, cheap, and independent of taste. Anything owned by another repository goes to the back or off the list, under the ownership rule in `SKILL.md`.

## The listing budget

Sum the description lengths across the sweep and compare against the listing budget in [frontmatter.md](frontmatter.md), which owns the numbers. If the total is near it, the highest-value change in the whole repo may be deleting three unused skills rather than improving any of them — and that is `/doctor`'s job, which has the usage data and the settings access to do it properly.

## Output

Report, in this order:

1. **Mechanical bugs** — skill, flag, one-line fix. Independent of everything else and worth fixing in one pass.
2. **Duplication and shadowing** — which pairs, which is the source of truth.
3. **Top 3–5 to review**, each with: the shape of the problem in one line, the leverage reason, and the expected effort.
4. **Listing-budget note** if the total is worth acting on.
5. **Explicitly out of scope** — externally owned skills, and bundled ones.

Then stop and let a human pick. Do not roll straight into reviewing the top entry: the ranking is structural, and a human knows which skills matter.
