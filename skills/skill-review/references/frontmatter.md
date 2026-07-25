# Frontmatter and platform rules

Read when raising any frontmatter finding. The rules differ by where the skill runs, and a valid Claude Code skill can be an invalid uploaded one.

Platform mechanics below are as of Claude Code 2.1.x and the Agent Skills standard at [agentskills.io](https://agentskills.io/specification.md) in July 2026, quoting the [Claude Code skills reference](https://code.claude.com/docs/en/skills) and the [platform skill best-practices page](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices). Numbers move between versions — verify one before building a finding on it.

## Two rule sets

| | Agent Skills open standard (agentskills.io) | Claude Code |
|---|---|---|
| `name` | **Required.** ≤64 chars, lowercase kebab-case, **must match the parent directory name** | Optional — falls back to the directory name |
| `description` | **Required.** ≤1024 chars | Optional, but *recommended*; without it the skill has no routing surface |
| Everything else | `license`, `compatibility` (≤500), `metadata`, `allowed-tools` | A larger set — see below |

Claude Code's own docs say *"All fields are optional. Only `description` is recommended."* Both statements are true of their own platform. Write for both unless the skill is Claude-Code-only: `name` + `description`, correct in either.

**No top-level `version`.** The standard does not define one; nest it under `metadata` if you want it. A top-level `version:` is a portability finding, not a style preference.

**Reserved words.** Names uploaded to the API or claude.ai may not contain `anthropic` or `claude`. A locally-loaded skill named `claude-*` works fine; the same bundle uploaded to claude.ai or `/v1/skills` is rejected on the name alone, and the directory must be renamed to match. Raise it whenever the skill might travel — which, for anything published, is always.

## Claude Code's extra fields

`when_to_use` (**underscore**, unlike the hyphenated fields), `argument-hint`, `arguments`, `allowed-tools` / `disallowed-tools`, `disable-model-invocation`, `user-invocable`, `model`, `effort`, `context: fork`, `agent`, `background`, `hooks`, `paths`, `shell`.

Two that change a review's conclusions:

- **`disable-model-invocation: true`** — the skill only runs when a human types it. A weak `description` is then a much smaller finding, and "it never triggers" is by design.
- **`context: fork` / `agent`** — the skill runs in a subagent. Its body is not paid for in the main context, which changes the tier-placement arithmetic in [rubric.md](rubric.md) dimension 4.

Check these before writing a finding about triggering or size.

## The budgets

- `description` ≤ **1024 chars** by the standard.
- `description` + `when_to_use` are truncated at **1,536 chars** in the skill listing. Over that, the end is silently cut — including, typically, the WHEN half.
- The whole skill listing is budgeted at roughly **1% of the context window**. Over budget, descriptions are dropped least-invoked-first, so routing degrades across *every* skill and worst for the newest ones — not just the offender. This is the one finding where one skill's bloat is somebody else's bug — see [sweep.md](sweep.md). Both budgets are settings (`skillListingMaxDescChars`, `skillListingBudgetFraction`), so a repo can have moved them.
- `SKILL.md`: keep under **500 lines** and roughly **5,000 tokens**.

## Failure modes worth knowing

**Malformed YAML** does not error loudly. The body loads with empty metadata, `/skill-name` still works, and the skill simply never triggers on its own. Symptom: "the skill exists but Claude never uses it." `claude --debug` shows the parse error.

**`name` not matching its directory** is invalid under the standard and a silent source of confusion under Claude Code, where the directory wins.

**Duplicate skill names across roots** — one shadows the other, and which one wins is not something to rely on. Edit the source of truth, not the shadow.

**Backslashes in paths** break on non-Windows. Always forward slashes.

**Hardcoded script paths** break the moment the skill is copied to another root. Use `${CLAUDE_SKILL_DIR}`, which resolves to the skill's own directory — in the rendered `SKILL.md` body, and in `allowed-tools` / `disallowed-tools` patterns.

It is a **render-time textual substitution of that exact string, not a shell variable.** Three consequences, all silent: a shell default (`${CLAUDE_SKILL_DIR:-.claude/skills/foo}`) does not match the substitution and then expands to the literal default, so the "portable" form is the broken one; the bare name `$CLAUDE_SKILL_DIR` does not match either, and expands to nothing because the variable is not in the environment; and reference files are read by the Read tool rather than rendered, so a `${CLAUDE_SKILL_DIR}` written in one stays literal. Keep the invocation in `SKILL.md` and have references point at it. The `allowed-tools` substitution needs Claude Code ≥ 2.1.129; on earlier versions that rule stays a literal string and matches nothing.

**MCP tools in `allowed-tools`** must be fully qualified as `ServerName:tool_name`; a bare tool name silently matches nothing.

## Description shape

The standard's examples read imperatively (*"Use this skill when…"*); the platform best-practices page says *"Always write in third person."* The shape that satisfies both, and the one Anthropic's own skills use: **capability first, trigger second.**

> Extracts text and tables from PDF files. Use when working with PDF documents, forms, or scanned contracts.

Write the trigger half in the vocabulary a *user* would use, not the implementation's. A description built from internal nouns routes on prompts nobody types.

## One thing the body must account for

`SKILL.md` is rendered into the conversation once, as a single message, and stays there for the session — it is **not re-read on later turns**. Instructions written as one-time setup steps ("first, read the config") are consumed once and then sit in context as history. Standing instructions ("when writing a query, use the schema in `references/schema.sql`") keep applying for the rest of the session.

Under compaction, the most recent invocation is re-attached with the first ~5,000 tokens of each skill file kept, within a combined ~25,000-token budget. Content past that point in a long file does not survive compaction — one more reason depth belongs in references that get loaded when needed rather than in a long body.
