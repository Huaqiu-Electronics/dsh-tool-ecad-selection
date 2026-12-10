# Agent Note: Share PCB selection through the DSH host

Status: implemented — The DSH host owns the selection shared by previews and conversation tools.

## Problem

The Hardware UI and the engineering review preview can show the same PCB in separate renderer instances. Users need to see the same footprint selection in both views and share it with the assistant. A selection must remain tied to its board and conversation, even when a user opens or closes other previews.

## Decision

The renderer interprets clicks and box gestures and draws the applied selection. The preview integration registers the board with the DSH plugin and forwards selection operations. The host resolves the board within the session working directory and derives its identity from the resolved path. It applies each operation to an immutable snapshot scoped to the session and board and advances the revision when that selection changes.

The explicitly activated preview determines which board the session presents as current. Closing that preview clears the current pointer while its board snapshot remains available for the session. Browser consumers subscribe through the selection reader and receive snapshots through the browser client. Host tools read the same state directly. When the review UI prepares an assistant draft, it attaches a fixed copy of the snapshot available at that moment so later selection changes cannot alter the draft attachment.

The [architecture reference](../../../../docs/architecture.md) describes the current interfaces and the responsibilities of the other repositories.

## Alternatives considered

- Store the selection in each renderer. This keeps a preview self-contained but gives separate views and host tools no common state.
- Keep one selection per session. Switching to a different board in the same conversation would expose footprints selected on the previous board.
- Store selections in persistent session history. The current selection follows a live preview and resets on host restart. The draft attachment preserves a snapshot when the user chooses to share it.

## Consequences

Two previews of the same resolved file can share a selection within a session. The receiving preview gets a snapshot on refresh, so remote updates can arrive after a short polling delay. A different session or board path has independent state. Previews must close their registrations and consumers must unsubscribe when their views are disposed. A host restart clears live selections. Draft attachments remain independent of the live state.

## Verification

The [integration suite](../../../../apps/dsh-tool-ecad-selection/tests/integration/selection.integration.spec.ts) covers service registration, sharing between preview clients, board and session isolation, and draft attachment handling. The [browser suite](../../../../apps/dsh-tool-ecad-selection/tests/browser/selection-dock.browser.spec.tsx) covers display of selected footprint details. Changes to the renderer or preview integration need the [DSH preview acceptance workflow](../../../skills/pcb-selection-dev-acceptance/SKILL.md) to exercise both previews in the host. No runtime checks were rerun when this decision was documented.
