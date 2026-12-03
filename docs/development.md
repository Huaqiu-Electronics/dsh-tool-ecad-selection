# Plugin development

Use the Node.js version supported by the [plugin manifest](../apps/dsh-tool-ecad-selection/package.json) and the pnpm version pinned in the [root manifest](../package.json).

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm package:dsh-plugin
```

The root commands delegate to the plugin. The build writes the host module, browser bundle, and public declarations to `apps/dsh-tool-ecad-selection/lib`. Packaging builds the plugin and writes a local archive to `apps/dsh-tool-ecad-selection/dist`.

## Run standalone DSH

In the sibling `dsh-pcb-eda` checkout, run:

```sh
pnpm launch-dsh:standalone --ecad-selection
```

The launcher builds the local renderer and links the selection plugin into the standalone profile alongside the hardware and review plugins. Use `--no-build` to reuse their build outputs. Use `--no-open` to keep using an existing browser tab.

## Link the KiCad profile

Point `HQ_ECAD_RENDERER_BUILD` to the absolute `ecad-renderer/dist/index.js` path when building `dsh-hardware-ui` and `dsh-engineering-workbench`. The `dsh-pcb-eda` command `pnpm link-plugins:kicad` discovers plugins under that repository's `packages` directory. Link the selection plugin from this checkout and any external consumer plugins into the same profile.

Use [local Git checks](development/git-checks.md) to set up hooks and [quality checks](development/quality-checks.md) to choose a focused command. To verify host loading, load the new artifact in an authorized DSH environment and confirm which host and browser entries it consumed. See [testing](testing.md) for the evidence each check provides.
