# Agent lessons

This file is a short-lived queue for reusable prevention gaps found while investigating recurring failures. Current behavior and permanent requirements belong in their owning documentation, skills, tests, or scripts.

## When to consult

Before implementation, read active candidates and inspect the owning module's instructions, tests, and acceptance guidance for relevant prevention actions. Follow candidate links when the task shares their trigger or boundary. Record applicable actions with planned acceptance in the task record. An empty queue does not mean the owning checks have no lessons to reuse.

Verify adoption through the check or review action actually performed. Reading a rule alone does not establish that it protected the change. No relevant lesson is a valid result. A task needs no separate lesson file.

## When to capture

Use this process when work follows a regression, repeated CI failure, reopened issue, rollback, or failed live acceptance.

At the end of each implementation task, briefly assess which assumption changed, what earlier checks missed, and what concrete prevention action is needed. If no new gap was demonstrated, report that only when useful. No candidate or reflection document is required. Fix the specific defect and add its owning regression check on the first occurrence. The promotion threshold below applies only to a reusable process rule.

When a failure appears after delivery, link it to the original task, revision or artifact, and acceptance evidence where available. Reproduce or isolate the new observation and explain what the earlier checks missed. Distinguish product defects from fixture, artifact, environment, and requirement errors before assigning a cause. Missing original evidence remains an explicit gap. Existing PCB issue and acceptance records retain their ownership and are linked when relevant rather than duplicated here.

Before adding a candidate:

- Record the observable failure and its source, such as a failing test, CI run, issue, or acceptance result.
- Confirm the cause from evidence. If the cause is uncertain, keep investigating in the task record rather than stating a hypothesis as a lesson.
- Check the owning documentation, skill, test, and script for an existing prevention rule. If a rule exists but did not help, identify the execution or coverage gap instead of copying the rule.
- Capture only a reusable prevention gap. A one-off defect with a complete owning regression check does not need a candidate.

Count independent incidents, not repeated jobs or retries from one incident. Separate failures caused by the same underlying gap count once unless a later change or independent environment demonstrates that the prevention still failed.

## Candidate format

Use one entry per distinct gap, with a lowercase hyphenated slug and every field below:

```markdown
### Candidate: concise-hyphenated-name

- **Rule:** The reusable prevention rule to consider.
- **Evidence:** Links to the observable incident and verified cause.
- **Cause:** The confirmed process or coverage gap.
- **Prevention:** A concrete test, script, or review question that can catch recurrence.
- **Occurrences:** Number of independent incidents and links or dates identifying them.
- **Owner:** The canonical document, skill, test suite, or script owner.
- **Since:** YYYY-MM-DD, the date of the confirmed incident or applicable mechanism.
- **Applies while:** The concrete mechanism or condition that keeps this candidate relevant.
```

Keep evidence sanitized. Do not include credentials, confidential board data, authorization headers, or raw private logs. An unconfirmed cause is not eligible for promotion.

Confirmed historical defects may also seed the manually selected [review evaluation](../docs/testing/review-evaluation.md) when they add a useful causal case and repaired control. Evaluating a case is separate from promoting a prevention rule. The occurrence threshold and canonical-owner requirements below still apply.

## Promotion

Promote a candidate after three independent incidents show the same prevention gap. A maintainer may promote a single independently verified incident earlier when it presents a material safety, security, or data-integrity risk. Record the reason in the owning ADR when durable rationale is needed.

Promotion means:

1. Put the rule in its single canonical owner, such as a testing reference, skill, contract check, or scenario script.
2. Add or update executable evidence when the rule can be checked mechanically. For review-only rules, phrase a concrete question in the owning review skill.
3. Run the focused check and `pnpm check:agent-docs` when governance files change.
4. Remove the candidate after its owner and prevention evidence are in place. If it is rejected as duplicate, unsupported, or not actionable, remove it and record any decision maintainers need in the task or owning ADR.

Candidates are reviewed as part of the triggering task and promoted through normal code review. Do not add a scheduled learning job.

## Applicability and retirement

Reassess `Applies while` when a task touches its mechanism. Retire a candidate when the mechanism is removed or prevention is established in the owning test, script, or review rule. Link that evidence in the task record. Keep durable rationale in the existing owning ADR when needed.

Age alone does not retire a valid candidate. An uncertain cause stays in the task record rather than becoming a permanent instruction. Retirement creates no separate archive.

The contract checker validates required fields, real ISO calendar dates, and Markdown references. It does not determine whether a natural-language condition still holds. Promotion thresholds and the prohibition on scheduled learning remain unchanged.

## Active candidates

No active candidates.
