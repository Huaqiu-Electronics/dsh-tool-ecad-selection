# Plugin development

Use the Node.js version supported by the [plugin manifest](../apps/dsh-tool-ecad-selection/package.json) and the pnpm version pinned in the [root manifest](../package.json).

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm package:dsh-plugin
```

The root commands delegate to the plugin. The build writes the host module, browser bundle, and public declarations to `apps/dsh-tool-ecad-selection/lib`. Packaging builds the plugin and writes a local archive to `apps/dsh-tool-ecad-selection/dist`.

Use [local Git checks](development/git-checks.md) to set up hooks and [quality checks](development/quality-checks.md) to choose a focused command. To verify host loading, load the new artifact in an authorized DSH environment and confirm which host and browser entries it consumed. See [testing](testing.md) for the evidence each check provides.
