---
name: ecad-selection-validate-change
description: Select and run focused verification for changes to the DSH ECAD Selection plugin, preview integration, or packaging.
---

# Validate an ECAD Selection change

Read the [testing guide](../../../docs/testing.md). Before editing, identify the affected entry point, expected result and neighboring behavior that must remain supported.

- Use the owning package's commands for source, lint, type or interaction changes. Include checks for affected consumers when an interface changes.
- Check packaging by inspecting the actual archive and its host and browser entries. Check interactive behavior in DSH when a runtime change crosses that boundary.
- Use [PCB selection acceptance](../pcb-selection-dev-acceptance/SKILL.md) when asked to accept box selection or selection synchronization through the real DSH views.
- Reinspect the actual diff before delivery. Report the commands run, their outcomes, and the boundaries or environments left unverified.
