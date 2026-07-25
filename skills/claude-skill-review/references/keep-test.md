# The keep test

Read before proposing any deletion.

The post reports removing over 80% of a system prompt with no measurable loss. It is easy to read that as permission to cut everything. It is not, for two reasons in the post itself: the advice is *"avoid making them overconstrained, **except in highly important areas**"*, and the cut was validated against **evaluations**, not by rereading the prompt and finding it tighter.

So a deletion needs a reason to go, and a check that nothing depended on it.

## Four outcomes, not one

Most over-constrained text should not be deleted. It should change tier or change form. Reach for the weakest action that fixes the problem:

| Outcome | When | Effect |
|---|---|---|
| **Convert** | The rule encodes a real goal as an absolute | Absolute → criterion Claude evaluates locally. The post's own before/after is this, not a deletion. |
| **Demote** | Correct and needed, but not on every invocation | Move to a reference, and name its trigger where it used to sit. |
| **Relocate** | It describes how to use a script, a tool, or a file | Move to that thing — its `--help`, its argument names, its own header. |
| **Delete** | It is generic, mechanically enforced elsewhere, or contradicted | Gone. Requires the tests below. |

Prefer convert and demote. They are reversible in review — the content is still in the diff, just moved — and they capture nearly all of the benefit, because the cost being removed is *conflict and upfront weight*, not the existence of the sentence.

## The five tests

A constraint may be **deleted** only if it fails all five. Failing any one means keep it — usually by converting or demoting rather than leaving it as-is.

**1. Irreversibility.** Does violating it cause harm that cannot be undone? Data loss, credential exposure, production mutation, spending money, sending something to a person, publishing, force-push, mass deletion. If yes: keep, keep it *absolute*, and do not soften the wording. This is the "highly important areas" clause, and it is the whole of it — safety, not preference.

**2. Non-inferability.** Could a competent session working in this repo have derived it by reading the code, running the tooling, or looking at the file system? If it could not — a silent four-minute start that looks like a hang, an ordering requirement with no error message, a service that fails closed, a convention that contradicts the tool's own default — keep it. This is the highest-value content in any skill. Restate it as a *fact* rather than a prohibition where possible: facts generalize, prohibitions only cover the case someone thought of.

**3. Scar tissue.** Was it added in response to a specific failure? `git log -S"<the phrase>" -- <path>` and read the commit message. A rule with a scar behind it stays until you can say why the failure cannot recur. "Newer models have better judgement" is a reason to convert it into a criterion; it is not evidence the failure mode is gone.

**4. External contract.** Is it imposed from outside — an API's requirement, a licence, a compliance rule, a platform limit, a house convention a human insisted on? Keep, and cite the source. Exception: if the contract is already enforced mechanically by lint, types, or CI, the skill restating it is pure duplication (shift 4) — delete the restatement and point at the enforcer.

**5. Cost asymmetry.** Is it cheap to obey and expensive to discover the hard way? A one-line instruction that saves an hour of debugging pays for itself thousands of times over, even for a model that would usually get it right.

Text that fails all five is, characteristically: generic engineering advice; a prohibition on a stylistic choice; a stated preference with no consequence attached; emphasis added to a rule that was already clear; or a restatement of something the harness already does.

## Emphasis is separable from the rule

`NEVER`, `CRITICAL`, `IMPORTANT`, bold, and capitals are a second axis. A rule can pass the keep test on substance while its packaging is still noise — three markers on one sentence do not make it three times more binding, they just raise the floor so that genuinely critical rules no longer stand out. Stripping emphasis from a kept rule is a legitimate change, and one of the safest.

Reserve maximum emphasis for test 1. If everything is critical, nothing is.

## Write down what you kept

Every constraint you considered and kept goes in the plan's **Considered and kept** section with the test it passed, in one line. Two reasons: the next review does not relitigate it, and a human reading the plan can see that the review looked at the dangerous parts rather than only the easy wins.

A review that deleted a lot and kept nothing is not a thorough review. It is an unfinished one.
