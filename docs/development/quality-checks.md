# Quality checks

The [root package manifest](../../package.json) delegates its checks to the [DSH plugin package](../../apps/dsh-tool-ecad-selection/package.json). Run `pnpm check` for the full plugin check. Use the smallest relevant command while working.

| Change | Check |
| --- | --- |
| Plugin source | `pnpm lint` and `pnpm typecheck` |
| Plugin formatting | `pnpm format:check` |
| Test behavior | `pnpm test`, with the focused suite or file when appropriate |
| Plugin entry points or bundle | `pnpm build` |
| Package contents or registration | `pnpm package:dsh-plugin`, then inspect the archive |
| Repository documentation | Verify local links and commands, then check affected files with Prettier |

See [testing](../testing.md) for evidence limits and [PR verification](../github-runner.md) for the CI jobs.
