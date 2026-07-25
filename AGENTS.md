# Working in this repo

A published skills repo. Every file here is read by someone else's agent in someone else's
repo, which is the whole constraint: nothing may assume this checkout, this machine, or the
repository a skill was originally written in.

## Adding a skill

1. `skills/<name>/SKILL.md`, with `name:` matching the directory exactly and a `description`
   under 1024 chars carrying both WHAT and WHEN. Depth goes in `references/`, executables in
   `scripts/`. The name may not contain `claude` or `anthropic` — reserved words that make
   claude.ai and `/v1/skills` reject the bundle on the name alone, while it installs fine
   everywhere else. `scripts/validate.mjs` fails the build on it.
2. Add `"./skills/<name>"` to the `skills` array in `.claude-plugin/marketplace.json`. It is
   the plugin's declared contents; missing from it, the skill is still discovered by the
   cross-agent installer but not grouped as part of the plugin.
3. Bump the `version` on both the marketplace `metadata` and the plugin entry. Without an
   explicit version Claude Code falls back to the git SHA and treats every commit as a new
   release.
4. `node scripts/validate.mjs` (what CI runs) **and** `claude plugin validate .` — they catch
   different things. Then actually install it somewhere and run `claude plugin list`: neither
   validator can tell you a plugin loaded.

Do **not** add a `plugin.json`. With entry-level `skills[]` and `strict: false`, any
`plugin.json` — including a metadata-only one with no component fields — produces
*"conflicting manifests"* and the plugin fails to load.

## Portability rules

- No absolute paths, no `~` outside a documented default, forward slashes only.
- Reference a script from `SKILL.md` as `${CLAUDE_SKILL_DIR}/scripts/x.mjs`. It is a
  render-time substitution of that exact string, not a shell variable: `${CLAUDE_SKILL_DIR:-…}`
  never matches and silently expands to the literal default, and reference files are read
  rather than rendered, so a placeholder written in one stays literal. Keep invocations in
  `SKILL.md` and have references point back at it.
- Scripts run on stock Node with no dependencies and no network. Tested on Node 20.
- No `plans/`, `docs/`, or repo-shaped paths a stranger will not have. Where a skill needs a
  default location, give one that works in an empty repo.
- Never write state under the plugin root — it rotates on update. `${CLAUDE_PLUGIN_DATA}` or
  the user's own scratch directory.

## Self-check

`skill-review` audits skills, including its own:

```bash
node skills/skill-review/scripts/skill-audit.mjs skills/<name> --flags
```

Empty output means no flags. CI runs `scripts/validate.mjs` as the gate and prints the audit for
information — the audit scores judgement, and a judgement call is the wrong thing to fail a build
on.
