# UI development workflow

Read [product scope](../../PRODUCT.md) and [architecture](../architecture.md) before designing changes. ECAD Selection is a DSH plugin with host and browser entry points. The plugin's selection interactions and synchronization are pending design.

## Inspect the owning preview

1. Use [Impeccable](../../.agents/skills/impeccable/SKILL.md) for interface design or review. Follow its context and playbook instructions.
2. Locate the real DSH preview in `dsh-pcb-eda` or `dsh-engineering-workbench`. For board rendering, inspect the relevant `ecad-renderer` entry point in `ecad-viewer`.
3. Check the existing gestures, controls, and focus behavior in that container. For a selection proposal, identify how the source view and receiving views present committed selection.

## Verify an implementation

Check changed UI at the host size and in the preview instances it affects. Verify keyboard focus, cancellation, and selection feedback where the change covers them. Use the [testing guide](../testing.md) and [PCB selection acceptance skill](../../.agents/skills/pcb-selection-dev-acceptance/SKILL.md) to match the evidence to the claim.
