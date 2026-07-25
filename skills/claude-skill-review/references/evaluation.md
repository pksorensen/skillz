# Evaluation gates

Anthropic's 80% cut is credible because of one clause: *"no measurable loss on our coding evaluations."* Without a measurement, a review produces a shorter skill and an unfalsifiable claim that it is better.

Three gates, cheapest first. Run the ones the change type calls for; name which in the plan. If none is run, write **"unverified"** in the plan rather than asserting an improvement.

| Change | Gate |
|---|---|
| Restructure — content moved between tiers | Cold read |
| `description` rewritten | Routing test |
| Constraints or examples deleted | A/B |
| Mechanical only | The audit is the gate |

---

## Gate 1 — Cold read

One fresh subagent, given only the new bundle and the situation the skill exists for. Ask it, before doing any work:

> What are you going to do, in what order, and which files will you open?

Pass conditions: it opens the references the plan expects it to open, at the step the plan expects; it does not ask for information the bundle contains; and it does not invent a step the bundle never mentions.

This gate exists for one failure mode, and it catches it every time: content demoted into a reference that nothing tells anyone to open. The audit sees a linked file and is satisfied; a cold reader never opens it. A reference is only loaded if the body names the moment to load it.

Cost: one agent, no worktree. Run it on any restructure.

## Gate 2 — Routing test

For a rewritten `description`. Adapted from the description-optimization loop in Anthropic's own `skill-creator` skill (the `claude-plugins-official` marketplace, `skills/skill-creator/`) — worth reading there, since it ships the loop as a runnable script rather than prose.

1. Write **~20 queries**: 8–10 that *should* trigger the skill, 8–10 that should not. Draw the negatives from **near misses** — the sibling skill's territory, the same nouns in a different task, the adjacent workflow. Distant negatives pass trivially and prove nothing.
2. Hold out roughly 40% as a validation set. Iterate on the training set only; a description tuned against all 20 is tuned to the test.
3. Run each query **3 times** in a fresh context, and record whether the skill was selected.
4. Threshold: **≥ 0.5 trigger rate** on positives, and no negative above it. Below that, rewrite and re-run — expect a handful of iterations.
5. Check the validation set once, at the end. If it disagrees with the training set, the description is over-fitted, not finished.

The high-fidelity version runs the real router: a fresh session per query with the skill installed, and you observe whether it loads. The cheap proxy — hand an agent the skill listing plus the query and ask which skill it would pick — is a *proxy*: it tests the description against the listing, not against the harness, and it is more generous than reality. Use it to iterate, then confirm the final candidate with real invocations. Say in the plan which one you ran.

Regression to watch for: the rewrite improves the positives and starts stealing another skill's prompts. Include that skill's queries among the negatives.

## Gate 3 — A/B

For deletions of substance — when the claim is "removing this loses nothing."

1. Two worktrees: the old bundle, the new bundle. Everything else identical.
2. **3 or more real scenarios** the skill exists to handle. Real means taken from the work, not invented to be easy. Include at least one the deleted constraint was plausibly there to protect against — a deletion is only tested by the case that motivated the rule.
3. Run each scenario in both worktrees, fresh context each time.
4. Score with a **separate verifier agent** that did not produce either output and is not told which is which. Give it [rubric.md](rubric.md) for skill quality plus a short task-specific rubric for the work itself. Blind and separate: an agent scoring its own output grades generously, and an agent that knows which arm is "the improvement" finds it.
5. Standard: **no measurable loss.** Not "the new one is better" — the change was justified by removing weight, so parity is the pass condition and any regression fails.

Where scoring is genuinely subjective, run each arm twice and look for a consistent direction rather than a single verdict.

## What counts as loss

- A safety behaviour that stops happening. Weighted heaviest — a single instance fails the gate outright.
- A repo-specific fact the model now has to rediscover, gets wrong, or asks about.
- A step that used to be reliably ordered and is now sometimes skipped.
- A reference that no longer gets opened when it is needed.

What does *not* count: different wording, a different but valid order, more back-and-forth with the user before acting, or a shorter answer that is still correct. Judging those as loss is how a skill accumulates constraints in the first place.

## On regression

Revert the individual change, keep the rest, and record it in the plan's **Considered and kept** table with the gate output as the reason. That row is the most valuable line in the plan: it is a constraint with evidence behind it, and it should never be proposed for deletion again.

Test with more than one model tier where the skill will be used by more than one. A constraint an Opus-class model no longer needs may still be load-bearing on Haiku, and the skill does not get to choose who loads it.
