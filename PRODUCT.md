# DSH ECAD Selection product reference

## Users and purpose

PCB engineers use DSH previews to inspect a board. A user clicks a footprint or drags a selection box, then sees the same selection in other previews of that board in the session.

## Current scope

The review panel follows the PCB selection. The conversation input shows a card with the selected references and expandable footprint details. Use **Remove from selection** on a card row to clear that object's highlight in other previews of the same board. Routing and footprint tools can read the current selection from DSH.

The PCB layer menu includes a **Selectable objects** filter for footprints, tracks, pads, and vias. Footprints are enabled by default. The filter applies to clicks and box selection. Hold Ctrl+Shift (Cmd+Shift on macOS) while clicking or dragging to remove the matching objects. To select only traces on an inner copper layer, show that layer, enable **Tracks**, and turn off **Footprints**. The filter is local to the preview. Other previews of the same board receive the resulting selection.

The review panel marks footprints by reference. The conversation card also shows tracks, pads, and vias. See [architecture](docs/architecture.md) for code ownership and the plugin API.
