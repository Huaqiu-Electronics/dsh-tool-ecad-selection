---
name: ecad-selection-code-review
description: Review a concrete diff in the DSH ECAD Selection project. Check selection behavior, host and renderer ownership, and whether the evidence covers the affected entry points.
---

# Review an ECAD Selection change

Read the actual diff, affected callers, [architecture](../../../docs/architecture.md), and [testing guide](../../../docs/testing.md). Identify the base and keep pre-existing work separate from the review scope.

- Trace the gesture, selection submission, host state and receiving view when the diff changes selection. Check scope, cancellation, subscription cleanup and event feedback where the changed path can exercise them.
- Check which package owns each change. A renderer applies and draws selections. Host integration determines which preview instances share state. Review those responsibilities against the current contract.
- For configuration or packaging, check the built host entry, browser entry and Cordis registration. Source names alone do not establish that DSH can load the artifact.
- Keep findings tied to a reproducible trigger, file and line, impact and expected behavior. Distinguish defects from tests that were skipped or could not prove the behavior. Order actionable findings by severity.
