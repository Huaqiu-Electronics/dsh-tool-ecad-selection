---
name: pcb-selection-dev-acceptance
description: Verify PCB box selection and selection synchronization in the actual DSH preview containers once the requested behavior is implemented.
---

# Verify PCB selection in DSH

Read [testing](../../../docs/testing.md) and the confirmed selection requirements for the change. While the plugin supplies only a scaffold, verify loading separately from selection behavior.

1. Load the intended plugin and renderer builds in DSH. Record the document, revision and preview instances used for acceptance.
2. Exercise the requested selection gesture. Check the full selected set in the source and receiving views. Exercise clearing, cancellation, and reopening a preview if the change covers them.
3. Check isolation using a different board or session when the change affects selection scope. Check other view types only when their mapping and support form part of the requested change.
4. Report what the host and views actually displayed, and which cases could not be exercised. A simulated bundle load only verifies the entry points.
