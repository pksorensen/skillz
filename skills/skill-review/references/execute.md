# Execute path

Applying a plan. Entered by `execute <plan-file>`, or by `<skill-path> execute` once the plan is written.

The plan is the instruction set. This file is the *protocol* — order, gates, and what to do when a gate fails.

## Who applies it

Dispatch a **subagent with fresh context** that reads the plan and the files the plan names, and nothing else. Not an economy measure: a plan that only works because the executor was in the room when it was written is a plan that will not work next month either. If the executor comes back with questions, the plan is the defect — fix the plan, then re-dispatch.

The reviewer does not edit the skill. It dispatches, then reads the diff and renders a verdict.

Worktree isolation is unnecessary for the edits themselves — one directory, `git checkout` away from clean. Take a worktree only when running the A/B gate, where the old and new bundles must exist at once.

## Preconditions

1. `git status --short <skill-dir>` — clean. Uncommitted work in the target directory means someone else is mid-change; stop.
2. Drift check every hash in the plan's table. Any mismatch: stop and report which file moved.
3. Capture the baseline: `node <audit> <skill-dir> --json > before.json`, in a scratch directory you create outside the skill — both this and `after.json` are throwaway, and the whole gate arithmetic depends on the pair surviving until the end of the run.

## Apply order

Work the changes top to bottom; the plan numbers them in this order for a reason.

**1. Mechanical.** Frontmatter validity, `name` matching the directory, broken links, missing scripts. These block everything else — you cannot measure the effect of a restructure while the audit is still failing to parse the file.

**2. Additive.** Create the new reference files. Move content out of `SKILL.md` into them. Add the link and the trigger sentence at the point the content used to sit.

**3. Subtractive.** Delete what the plan says to delete; convert absolutes to criteria; strip emphasis from rules that stay.

**4. The `description`, last and alone.** It is the routing surface, and it is the one field where a change nobody notices in review can quietly stop the skill from ever loading. Apply it as its own step so the routing test measures it in isolation.

Additive before subtractive is the load-bearing part of the order. Content is relocated before anything is removed, so the intermediate state is never lossy and `git diff` shows a move rather than a deletion plus an unrelated addition.

## Gates

After stage 1 and again after stage 3:

```bash
node <audit> <skill-dir> --json > after.json
```

- Flags named in the plan's Done criteria are gone; **no new flag appeared**. A restructure that clears `front-loaded` and introduces `unreachable-files` moved content somewhere nothing loads it — that is a regression, not progress.
- Every reference file is reachable from `SKILL.md`.
- `git diff --stat` touches only the skill directory.

**Content conservation**, after stage 2 and stage 3:

```bash
git diff -U0 -- <skill-dir> | command grep '^-' | command grep -v '^---'
```

Every removed line must either appear as an added line elsewhere in the same diff, or be listed as a deliberate deletion in the plan. A line that is in neither category was lost by accident. This check catches the single most common execute failure, and it costs one command.

**Behaviour gate**, once, at the end — [evaluation.md](evaluation.md). Which gate applies is named in the plan.

## When a gate fails

Revert the failing change, not the run. `git checkout -- <the one file>` if the stage is separable, otherwise re-apply the stage without that change. The rest of the plan stands: these changes are deliberately independent of each other.

Record the failure in the plan's status block with the gate output. A change that could not be applied is information the next review needs — silently dropping it means the next pass proposes it again.

Never work around a STOP condition. It is in the plan because the reviewer could not tell, in advance, what the right answer would be.

## Finishing

- Update the plan: status, the commit the work sits on, gate results, anything skipped and why.
- Update the plan index alongside the plan — see [plan-template.md](plan-template.md), which owns where both live.
- **Do not commit and do not push.** Leave the working tree for the user to read as `git diff`. This holds even when the change is obviously correct — the whole value of the plan/execute split is that a human sees the diff before it becomes history.
- Report: what changed, the before/after numbers (lines, upfront ratio, flags), gate results, and what was deliberately left alone.

## Rollback

`git checkout -- <skill-dir>`. One directory, nothing committed, no other file touched. Say this in the report so the user knows how cheap rejection is.
