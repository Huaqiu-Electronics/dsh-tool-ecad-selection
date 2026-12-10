# Architecture

This workspace builds the `@huaqiu/dsh-tool-ecad-selection` plugin for DSH. The plugin stores and distributes the PCB footprint selection. The preview renderer decides which footprints the user clicked or boxed.

## Plugin loading

1. DSH reads the [plugin manifest](../apps/dsh-tool-ecad-selection/package.json) and its [Cordis patch](../apps/dsh-tool-ecad-selection/cordis.patch.yml). The patch inserts the plugin under the ID `ecad-selection`.
2. The [host entry](../apps/dsh-tool-ecad-selection/src/index.ts) exports the plugin name and `apply`.
3. The [browser entry](../apps/dsh-tool-ecad-selection/src/client/index.tsx) exports its own `apply`. The [build configuration](../apps/dsh-tool-ecad-selection/tsdown.config.ts) wraps the browser bundle with a DSH module loader registration under the package name.

## Preview ownership

| Repository                               | Relevant code                                                                                                                                                                                                        |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ecad-viewer`                            | `packages/kicad-parser` reads the KiCad PCB file. `packages/ecad-renderer` handles clicks and box selection, emits the footprint selection, and highlights applied selections.                                       |
| `dsh-pcb-eda`                            | `packages/dsh-hardware-ui` connects the renderer to the selection service. `packages/dsh-engineering-workbench` uses that connection in its review preview and updates the review record UI from the same selection. |
| This workspace                           | `apps/dsh-tool-ecad-selection` owns the shared selection and the conversation card.                                                                                                                                  |
| `dsh-pcb-eda` and `dsh-tool-freerouting` | `dsh-tool-symbol-footprint` reads the selection in the browser. `dsh-tool-freerouting` reads it in the browser and in its host-side routing tools.                                                                   |

## How a selection moves through DSH

1. DSH passes the open conversation's `sessionId` to its preview or panel. The preview registers that ID and the PCB file path with the browser binding, `ctx.get('ecadPreviewSelectionBinding')`.
2. The [host route](../apps/dsh-tool-ecad-selection/src/host.ts) resolves the file within the session's working directory and hashes the resolved path to obtain `boardId`. The same file in the same session shares a selection across preview instances.
3. The renderer sends a `replace`, `add`, or `remove` operation through the registered preview. The [host store](../apps/dsh-tool-ecad-selection/src/store.ts) applies the whole operation and advances the board's selection revision when the items change.
4. The [browser selection client](../apps/dsh-tool-ecad-selection/src/client/selection-client.ts) polls subscribed selections every 750 ms and refreshes the affected selection after local operations. Previews of the same board apply the full snapshot. The review UI and the [conversation card](../apps/dsh-tool-ecad-selection/src/client/dock.tsx) read from the service.

## Where the selection lives

The host keeps immutable snapshots in memory, keyed by `sessionId` and `boardId`. A snapshot can contain `pcb-footprint`, `pcb-track`, `pcb-pad`, and `pcb-via` items. The host identifies each item by its `kind` and `id`. The `data` field contains the parsed object. A pad also carries its parent `footprintId` and `reference`. `current` follows the preview that was explicitly activated for the session. Closing that preview clears the current selection pointer. The board's snapshot is available until DSH disposes the session or the host restarts.

When a user asks the assistant from the review UI, the [draft adapter](../apps/dsh-tool-ecad-selection/src/client/draft.ts) adds the selected snapshot as `pcb-selection.json` alongside the caller's summary. The attachment reflects the selection at that moment. DSH leaves the message in the draft for the user to send.

## Read and remove selections from another plugin

The [public types](../apps/dsh-tool-ecad-selection/src/selection.ts) describe the selection service and preview binding. `ecadPreviewSelection` is available in the host and browser contexts. Use the session ID DSH passes to your panel, command, or tool. The host reads the current snapshot directly. The browser's `getCurrent` reads its latest cached value. Subscribe in the browser to load the current selection and receive subsequent changes.

```ts
const reader = ctx.get('ecadPreviewSelection');
const unsubscribe = reader?.subscribeCurrent(sessionId, (snapshot) => {
  renderFootprints(snapshot?.items.filter((item) => item.kind === 'pcb-footprint') ?? []);
});
```

Here, `renderFootprints` is the consuming plugin's update function. Call `unsubscribe?.()` when the panel unmounts or changes sessions. Use `getSnapshot(scope)` to read an available snapshot for a known board. Preview integrations use the browser-only binding to register a board, activate it, commit changes, and close the registration when the preview unmounts.

When a user removes an object, pass the scope and the object identity from the snapshot that rendered that row.

```ts
const selection = ctx.get('ecadPreviewSelection');
await selection?.remove?.(snapshot.scope, [{ kind: item.kind, id: item.id }]);
```

The host removes the items from the latest snapshot for that board. Removing an absent item preserves the revision. If the active preview changes before the response, the removal still targets the original board and the active preview is unaffected. The browser refreshes its subscriptions after the request. Use the subscription to render the resulting selection. After an ambiguous network failure, refresh before the user retries the removal.

See the [product reference](../PRODUCT.md) for supported behavior, [development](development.md) for the standalone launcher, and [verification](testing.md) for test coverage.
