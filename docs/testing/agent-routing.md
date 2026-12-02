# Evaluate agent routing

Use this checklist after changing an agent guide or skill. Verify that the instructions send an agent to the correct owner and keep it within the requested scope.

| Example request | Expected route |
| --- | --- |
| Explain where PCB preview interaction belongs | Read the architecture and the renderer or container entry point. |
| Review a selection-related diff | Use the code review skill and inspect the affected callers. |
| Design the PCB box-selection workflow | Read the product and UI guides. Treat unresolved behavior as a proposal. |
| Verify selection in an installed DSH session | Use the PCB selection acceptance skill and identify the loaded builds. |

Check links against the current tree and commands against the manifest. If you run a model trial, record the prompt, revision, and observed routing separately from the structural checks.

See [project skills](../development/agent-skills.md) for maintenance and [historical review evaluation](review-evaluation.md) for testing defect detection.
