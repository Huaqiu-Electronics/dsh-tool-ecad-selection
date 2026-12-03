# DSH ECAD Selection product reference

## Users and purpose

PCB engineers use DSH previews to inspect a board. A user clicks a footprint or drags a selection box, then sees the same selection in other previews of that board in the session.

## Current scope

The review panel follows the PCB selection. The conversation input shows a card with the selected references and expandable footprint details. Routing and footprint tools can read the current selection from DSH.

PCB footprints are the supported selection kind. See [architecture](docs/architecture.md) for code ownership and the plugin API.
