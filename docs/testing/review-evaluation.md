# Evaluate historical code reviews

Use historical cases to check whether a reviewer detects a confirmed defect or proposes a harmful repair. Keep historical results separate from verification of a current change.

- Select fixed base, broken and repaired revisions. Record the trigger, observable behavior, owning boundary and the evidence used to confirm the defect.
- Give the reviewer the broken change and contract. Keep the expected finding and repaired control out of the review input.
- Run a probe that distinguishes the broken and repaired revisions. Judge whether the review identifies the cause, impact and affected entry point. Record skipped runtime checks and environment limits.
- Keep the input and rubric stable when comparing reviewers. Retain revision IDs, commands and results for each case.

Follow [lesson capture](../../.agents/lessons.md) before making a case a permanent regression check. Use [PCB selection acceptance](../../.agents/skills/pcb-selection-dev-acceptance/SKILL.md) for current DSH interactions.
