# DSH ECAD Selection

This workspace contains the [ECAD Selection plugin](apps/dsh-tool-ecad-selection/README.md) for DSH. It shares PCB footprint selections across previews of the same board in a DSH session and makes the current selection available to other plugins.

## Develop the plugin

Use the Node.js and pnpm versions specified in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm package:dsh-plugin
```

The build outputs are in `apps/dsh-tool-ecad-selection/lib`. The local package archive is in `apps/dsh-tool-ecad-selection/dist`.

See [architecture](docs/architecture.md) for repository boundaries and [development](docs/development.md) for hooks and the local host workflow.
