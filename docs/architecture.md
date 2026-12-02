# Architecture

This workspace builds the `@huaqiu/dsh-tool-ecad-selection` plugin for DSH. The host and browser entry points currently provide a scaffold. The PCB selection gesture and synchronization contract are pending design.

## Plugin loading

1. DSH reads the [plugin manifest](../apps/dsh-tool-ecad-selection/package.json) and its [Cordis patch](../apps/dsh-tool-ecad-selection/cordis.patch.yml). The patch inserts the plugin under the ID `ecad-selection`.
2. The [host entry](../apps/dsh-tool-ecad-selection/src/index.ts) exports the plugin name and `apply`.
3. The [browser entry](../apps/dsh-tool-ecad-selection/src/client/index.tsx) exports its own `apply`. The [build configuration](../apps/dsh-tool-ecad-selection/tsdown.config.ts) wraps the browser bundle with a DSH module loader registration under the package name.

## Preview ownership

| Repository | Relevant code |
| --- | --- |
| `dsh-tool-catch` | DSH plugin registration, build, and package. |
| `dsh-pcb-eda` | `packages/dsh-hardware-ui` embeds the document and hardware previews in DSH. |
| `dsh-engineering-workbench` | Engineering workbench preview mounts. |
| `ecad-viewer` | `packages/ecad-renderer` draws the canvas. `packages/kicad-parser` reads the KiCad file model. |

The [product reference](../PRODUCT.md) describes the proposed PCB workflow and its current scope. See [development](development.md) for commands and [testing](testing.md) for what those commands verify.
