# Local Git checks

The repository uses [Lefthook](../../lefthook.yml). Install the workspace dependencies before installing hooks.

```sh
pnpm hooks:install
```

Pre-commit checks staged whitespace and runs plugin lint. Pre-push runs the plugin type check. You can run each hook manually from the repository root.

```sh
pnpm hooks:pre-commit
pnpm hooks:pre-push
```

Run [the full plugin check](quality-checks.md) when the change needs test coverage. [PR verification](../github-runner.md) describes what CI runs.
