# Development and review workflow

Use the repository and scoped agent guides to determine which code owns the change. See [architecture](architecture.md) for the boundary between the DSH plugin, preview containers, and renderer.

## Before editing

1. Record the current worktree state and identify the files the task owns.
2. Find the affected entry point and its callers. Use the [change validation skill](../.agents/skills/ecad-selection-validate-change/SKILL.md) to select evidence.
3. Describe the trigger, expected result, and behavior that must continue to work. For a future selection change, confirm the relevant gesture and synchronization rules before treating them as requirements.

## Verify and review

- For documentation, verify local links, referenced commands, and formatting.
- For plugin changes, choose focused checks from [testing](testing.md). An archive inspection establishes packaging. An installed DSH session establishes what the host actually loads.
- Use the [code review skill](../.agents/skills/ecad-selection-code-review/SKILL.md) to inspect the final diff. Record applicable defects and remaining evidence gaps separately.
- For interactive PCB selection acceptance, use the [DSH preview acceptance skill](../.agents/skills/pcb-selection-dev-acceptance/SKILL.md) after the behavior is implemented.

Record consequential decisions using the [decision record guide](development/decision-records.md). Follow [lesson capture](../.agents/lessons.md) when a verified failure exposes a reusable prevention gap.
