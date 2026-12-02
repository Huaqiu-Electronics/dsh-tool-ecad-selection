---
name: react-doctor
description: Inspect React diagnostics after React changes or when asked to run React Doctor. Use the repository-pinned version and declared scripts, triage changed behavior, and verify accepted fixes. Rule explanations and configuration changes use the installed version's capabilities.
---

# React Doctor

Use this skill for React diagnostics. Follow the owning module's instructions and the [testing policy](../../../docs/testing.md) for behavior verification.

## Run the installed checks

The plugin package owns the React Doctor version and arguments. Run `pnpm --filter @huaqiu/dsh-tool-ecad-selection run doctor`. These scripts disable scoring, so compare findings rather than health scores. For another workspace, inspect its package scripts and use its owning check when available.

Before a React change, retain relevant diagnostics when a comparison is needed. After the change, distinguish newly introduced findings from existing debt. Investigate errors first, then warnings, and verify accepted fixes through the affected user behavior.

Do not install a newer CLI or fetch a remote playbook as an implicit part of a scan. For additional arguments, read `pnpm exec react-doctor --help` from the installed version before using them. Do not infer support from a newer release's documentation.

## Triage and completion

Inspect the owning code and callers before accepting a diagnostic. Record a concrete reason when a finding does not apply. Fix task-owned defects without broad cleanup or suppression of unrelated debt.

A diagnostic scan does not prove interaction correctness. Select evidence through the [validation skill](../ecad-selection-validate-change/SKILL.md) and report the command, exit status, resolved findings, and remaining diagnostics.

For rule explanations or configuration changes, read the [rule guidance](references/explain.md). Change configuration only within the user's requested scope.
