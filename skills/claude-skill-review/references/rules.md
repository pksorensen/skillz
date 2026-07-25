# The yardstick: context engineering for Claude 5 generation models

Source: [The new rules of context engineering for Claude 5 generation models](https://claude.com/blog/the-new-rules-of-context-engineering-for-claude-5-generation-models) — Thariq Shihipar, Anthropic, 24 July 2026. Quotes below are verbatim from that post, marked as block quotes and reproduced for commentary; the original carries the full argument and is worth reading before using this file to argue anything. © Anthropic.

The headline result: Anthropic *"removed over 80% of Claude Code's system prompt for models like Claude Opus 5 and Claude Fable 5 with no measurable loss on our coding evaluations."*

The cause of the bloat, in their words:

> Overall, we found that we were overconstraining Claude Code, both through our system prompt and in our CLAUDE.md files and skills.
>
> For example, when we read transcripts of our own internal usage of Claude Code, we see several conflicting messages in a single request like "leave documentation as appropriate," or "DO NOT add comments" as our system prompt, skills, and user requests clash with each other.
>
> Generally, Claude can interpret the user's intent to get to the right answer, but Claude must think more carefully about these overlapping and conflicting messages before deciding what to do.

Two ideas do the load-bearing work, and a review should keep returning to them:

1. **Conflict is the real cost.** A rule isn't just tokens — it is something Claude has to reconcile against the system prompt, other skills, and the user's actual request. Contradiction burns reasoning that would otherwise go into the task.
2. **The constraints were priced for older models.** They bought worst-case safety at the cost of being wrong on a subset of prompts. That trade no longer pays: *"we have since found we can delete many of them and let the model use surrounding context and judgement instead."*

---

## The six shifts

Each shift is a review dimension. For each one: what to grep for, and what "good" reads like.

### 1. Then: give Claude rules → Now: let Claude use judgement

> Still, without these guardrails for older models, the comments Claude wrote would be incorrect in many cases and we had to accept this tradeoff. But newer models have better judgement and can handle these decisions well without explicit rules.

Their own before/after, verbatim:

| | |
|---|---|
| **Before** | *In code: default to writing no comments. Never write multi-paragraph docstrings or multi-line comment blocks — one short line max. Don't create planning, decision, or analysis documents unless the user asks for them — work from conversation context, not intermediate files.* |
| **After** | *Write code that reads like the surrounding code: match its comment density, naming, and idiom.* |

Read that pair closely — it is the whole method in miniature. The rewrite is not "the rule, but softer." It replaces an *absolute* with a *criterion Claude can evaluate against the situation in front of it*. Four prohibitions became one observation-driven instruction, and it generalizes to cases the prohibitions got wrong.

**Signals:** `NEVER`, `ALWAYS`, `MUST`, `DO NOT`, `CRITICAL`, `IMPORTANT`, `under no circumstances`, numeric caps on style ("one short line max", "3–5 bullets"), blanket bans on a whole category of output.

**Good reads like:** a stated goal plus the local signal to judge it by. "Match the surrounding style." "Keep it as short as the thing it documents." "Prefer the repo's existing pattern — see `X`."

**Do not blanket-delete.** Some constraints are load-bearing. Apply [keep-test.md](keep-test.md) to every candidate deletion.

### 2. Then: give Claude examples → Now: design interfaces

> The number one rule for tool usage was to give Claude examples on how to use them. With our newest models, we've found that giving examples actually constrains them to a certain exploration space.
>
> Instead of using examples, think more about the design of your tools, scripts and files - what parameters does Claude have and how can they be more expressive?
>
> For example, in the Todo tool example, just listing status as an enumeration between pending, in_progress, and completed, hints to Claude about how to use it. The instruction on keeping one item in_progress helps define our requested behavior.

The failure mode is subtle: a worked example doesn't merely cost tokens, it *anchors*. Claude solves the shape of the example instead of the shape of the problem. Three examples of the easy case teach that the easy case is the job.

**Signals:** multi-step walkthroughs of a single scenario; three variations of the same call; long sample outputs; "Example 1 / Example 2 / Example 3"; a script whose flags are undocumented while a prose example shows one invocation.

**Good reads like:** the affordance carries the meaning. Enumerate the legal values instead of demonstrating one (`status: pending | in_progress | completed`). Name parameters so the intent is obvious. State the invariant ("exactly one item is `in_progress`") rather than showing a transcript where it happens to hold. If a skill drives a script, the script's `--help` and argument names are part of the skill's prompt — improve them and the prose shrinks by itself.

Keep an example when it encodes something structural that cannot be named — an output *format contract*, a non-obvious file layout. One canonical example beats three illustrative ones.

### 3. Then: put it all upfront → Now: use progressive disclosure

> Since then, Claude Code has gotten very competent at using progressive disclosure - loading the right context at the right times. For example, we moved verification and code review into their own skills that Claude Code could selectively call.
>
> But progressive disclosure is not just for skills, we also use it for tools. Some of our tools are 'deferred loading,' which means the agent must search for their full definitions using ToolSearch before using them.
>
> The same can be applied to your own CLAUDE.md and Skill.md files. A common myth is that you want to make these a central repository for every known practice that you might run into, because Claude would not find it otherwise. Instead, consider having a tree of files that can be loaded at the right time.

Note which myth is being named: *that Claude won't find it otherwise*. That was the fear driving every monolithic SKILL.md. It's false now — so the cost of front-loading has no upside left.

Three tiers, and every line of a skill sits in exactly one:

| Tier | Cost | Belongs there |
|---|---|---|
| `description` frontmatter | paid **every session, always** | what this is, when to reach for it |
| `SKILL.md` body | paid **whenever the skill triggers** | the decision procedure — steps, branches, when to load which reference |
| `references/*.md`, `scripts/` | paid **only when opened** | depth: rubrics, templates, formats, edge cases, long tables |

**Signals:** SKILL.md over ~500 lines (hard ceiling) or over ~60% of the bundle's prose; exhaustive tables consulted in one branch only; edge cases inline; a file nobody links to (unreachable ⇒ never loaded); nesting past `references/topic.md`.

**Good reads like:** SKILL.md is a router. It answers "what am I doing, in what order, and where is the detail" — and names the trigger for each reference: *"Read `references/rubric.md` before scoring."* A reference nobody is told to open is dead weight.

### 4. Then: repeat yourself → Now: simple tool descriptions

> Earlier Claude models could sometimes need repeated instructions or be more likely to listen to instructions at the end of their context window than at the start. This meant our system prompt would sometimes have references to tools in the main system prompt as well as instructions in the tool description.
>
> We found we could delete these repeat examples and put instructions on how to use tools in the tool descriptions rather than the system prompt.

Repetition was a hedge against unreliable attention across a long context. That hedge is no longer needed, and it was never free: two copies drift, and once they disagree you have manufactured the conflict from the top of this file.

**The rule that follows: each instruction lives exactly once, at the point of use.** How to invoke a script belongs with the script (its `--help`, its argument names), not restated in three markdown files. Guidance about a reference belongs in the reference.

**Signals:** the same sentence in SKILL.md and a reference; a rule stated in the skill *and* in CLAUDE.md *and* in a script's header comment; two skills that are byte-identical copies in different roots; a summary of a reference file that sits directly above the link to it.

### 5. Then: memory in CLAUDE.md files → Now: auto-memory

> We used to encourage users to save things to Claude's memory, by using the # hotkey to write to their CLAUDE.md automatically. Instead, Claude now automatically saves memories that are relevant to the work and to you.

**Signals:** a skill telling the user or Claude to append to CLAUDE.md, to run `#`, or to hand-maintain a notes/decision log purely so context survives the session; instructions duplicating what auto-memory already captures.

**Good reads like:** durable *project* facts stay in the repo where they belong (ADRs, specs, code). Session continuity is the harness's job now, not a ritual the skill enforces. A skill that genuinely produces an artifact people read — a plan file, a report — is not this anti-pattern; the tell is bookkeeping whose only consumer is the next session's Claude.

### 6. Then: simple specs → Now: rich references

> But we've found that Claude can handle increasingly more complicated references. Instead of simple markdown files, Claude can reference HTML artifacts created by our new artifacts feature.
>
> You may also give Claude references in the form of code. A spec may also be a detailed test suite, or a function in a different codebase that Claude might port.
>
> Rubrics are another form of references. Rubrics allow Claude to try and verify your taste in a particular field (e.g. what does a good API design look like) by using dynamic workflows and spinning up verifier agents with those rubrics.

And from the References section:

> Generally you should prefer files that are in code as it provides clear, high-fidelity instructions to Claude in a language it knows very well. For example, a HTML mockup of a design will generally produce better results than a description of the design or a screenshot.

Prose describing a precise thing is a lossy encoding of it. If the artifact can *be* the spec, point at the artifact.

| Prose in a skill | Richer reference |
|---|---|
| describing the expected output shape | a real output file, or a schema, checked in |
| describing the conventions to follow | `file.ts:40-60` as the exemplar to match |
| describing correct behavior | the test suite that asserts it |
| describing a design | the HTML mockup or artifact |
| describing what "good" looks like | a **rubric** a verifier agent can score against |
| restating a CLI's usage | the CLI's own `--help` |

**Signals:** long prose specifications of things that exist as files; hand-copied code snippets that will drift from their source; taste described in adjectives with no rubric behind them; zero pointers into the repo from a skill that is entirely about this repo.

---

## The four surfaces

> Pulling this all together, what does this look like when you assemble your context?

**System prompt** — *"heavily tied to the product context… For Claude Code, you will likely never modify this, but if you are building your own agent harness, this is where you should spend a lot of time."* Out of scope for a skill review; in scope when reviewing a harness you own.

**CLAUDE.md** — *"Keep your CLAUDE.md lightweight and briefly describe what your repo is for, but spend most of the tokens on gotchas inside of the codebase… Avoid stating 'the obvious' things Claude should know by looking at your file system or your repo. Use progressive disclosure heavily, for example if you have several unique instructions on how to verify your work, create a verification skill and reference it from your CLAUDE.md."*

The gotcha test: could Claude have worked this out by reading the repo? If yes, delete it. If no — a service whose first boot goes silent for four minutes and looks like a hang; a convention the tooling's own default contradicts — that is exactly what the tokens are for. [keep-test.md](keep-test.md) is where that test is applied.

**Skills** — *"Think of skills as lightweight guides to let Claude find information when needed. Avoid making them overconstrained, except in highly important areas. For long skills, try and use progressive disclosure as much as possible - divide it into many files and split them out. It's best when skills encode particular opinions, knowledge, or best practices that are particular to you, your team, or product."*

Three tests fall out of that paragraph, and they are the spine of a skill review:

- **Guide, not cage** — "except in highly important areas" is the exception clause. Keep it narrow and deliberate, don't let it swallow the rule.
- **Split, don't swell** — length is not the problem; length *in the always-loaded tier* is.
- **Particular, not generic** — anything true of software in general is something Claude already knows. Value is in what is true of *you*: your opinions, your product's quirks, your team's hard-won gotchas. Generic content is worse than absent — it dilutes the specific content next to it.

**References** — *"You can @ mention files to include them as references… This might be in specs files, mockups, or even entire codebases."* Prefer code over prose. See shift 6.

---

## The trap: this post is not a licence to delete everything

Read the exception clause in the Skills paragraph above, and read the headline result again — the cut was validated against evaluations, not by rereading the prompt and finding it shorter. A review that only subtracts is therefore unfinished, and two obligations follow:

1. Every deletion passes [keep-test.md](keep-test.md).
2. Claims of no loss need evidence. [evaluation.md](evaluation.md) has the cheap versions.

Anthropic also shipped `/doctor` (`claude doctor`) to *"rightsize your skills, and CLAUDE.md files"* automatically. Run it — it is the fast pass. This skill is the slow pass: repo-aware, evidence-backed, with a reviewable plan and a verified execute path.
