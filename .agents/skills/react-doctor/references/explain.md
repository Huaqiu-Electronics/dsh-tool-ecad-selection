# Explain and configure rules

Use this reference when the user asks why a React Doctor rule fires or requests a configuration change. Fixing a diagnostic remains the main skill's workflow.

1. Identify the complete rule key and inspect its diagnostic and affected code.
2. Read `pnpm exec react-doctor --help` and the installed implementation or configuration types before proposing a CLI subcommand or configuration field.
3. Explain the behavior the rule protects and whether the current code violates it. Use the repository-pinned version as evidence.
4. If the user requests a configuration change, use the narrowest supported control. Preserve unrelated configuration and explain the effect on which files or rules run.
5. Run `pnpm doctor` or `pnpm doctor:ci` and verify that the intended diagnostic changed without concealing unrelated errors.

Do not use commands or configuration shapes from a newer release without checking installed support. Do not disable a rule solely to make a task's check pass. Report unresolved disagreements and existing findings separately from regressions.
